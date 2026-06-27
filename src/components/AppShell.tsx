"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KakaoMap } from "@/components/map/KakaoMap";
import { MOCK_FRIENDS } from "@/lib/kakao/mock";
import { computeCentroid, haversineMeters } from "@/lib/geo/centroid";
import type { Restaurant } from "@/types/restaurant";
import type { Coordinates } from "@/types/transport";
import type { ParticipantRoute, RouteMode } from "@/types/group";

type Phase = "idle" | "recommended" | "decided" | "live";

const MODE_LABEL: Record<RouteMode, string> = {
  car: "자동차",
  transit: "대중교통",
  walk: "도보",
};
// 모드별 평균 속도 (m/분)와 추가 대기(분)
const MODE_SPEED: Record<RouteMode, { mpm: number; wait: number }> = {
  car: { mpm: 400, wait: 2 },
  transit: { mpm: 250, wait: 6 },
  walk: { mpm: 70, wait: 0 },
};

const ANIM_MS = 10000;

function estimateRoute(
  participantId: string,
  start: Coordinates,
  dest: Coordinates,
  mode: RouteMode
): ParticipantRoute {
  const distanceMeters = Math.round(haversineMeters(start, dest) * 1.3);
  const { mpm, wait } = MODE_SPEED[mode];
  return {
    participantId,
    mode,
    distanceMeters,
    durationMinutes: Math.max(1, Math.ceil(distanceMeters / mpm) + wait),
    path: [start, { lat: dest.lat, lng: dest.lng }],
    isEstimate: true,
  };
}

function interpolate(a: Coordinates, b: Coordinates, t: number): Coordinates {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

function kakaoRouteLink(
  fromName: string,
  from: Coordinates,
  toName: string,
  to: Coordinates
): string {
  return `https://map.kakao.com/link/from/${encodeURIComponent(fromName)},${from.lat},${from.lng}/to/${encodeURIComponent(toName)},${to.lat},${to.lng}`;
}

export function AppShell() {
  const friends = MOCK_FRIENDS;
  const centroid = useMemo(
    () => computeCentroid(friends.map((f) => ({ lat: f.lat, lng: f.lng }))),
    [friends]
  );

  const [phase, setPhase] = useState<Phase>("idle");
  const [prefInput, setPrefInput] = useState("고기");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [activeFriend, setActiveFriend] = useState<string | null>(null);
  const [modes, setModes] = useState<Record<string, RouteMode>>({});

  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1 (wall clock)
  const rafRef = useRef<number | null>(null);
  const startTsRef = useRef<number | null>(null);

  // 1. AI 추천 받기
  const handleRecommend = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const preferences = prefInput
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participants: friends.map((f) => ({ lat: f.lat, lng: f.lng })),
          preferences,
          count: 3,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "추천 실패");
      const data: { restaurants: Restaurant[] } = await res.json();
      if (!data.restaurants?.length) throw new Error("추천 결과가 없습니다");
      setRestaurants(data.restaurants);
      // 각 친구의 초기 투표 = 가장 가까운 추천 식당
      const initVotes: Record<string, string> = {};
      friends.forEach((f) => {
        let best = data.restaurants[0];
        let bestD = Infinity;
        data.restaurants.forEach((r) => {
          const d = haversineMeters({ lat: f.lat, lng: f.lng }, r);
          if (d < bestD) {
            bestD = d;
            best = r;
          }
        });
        initVotes[f.id] = best.id;
      });
      setVotes(initVotes);
      setPhase("recommended");
    } catch (e) {
      setError(e instanceof Error ? e.message : "추천 중 오류");
    } finally {
      setIsLoading(false);
    }
  }, [friends, prefInput]);

  // 투표 집계 → winner
  const tally = useMemo(() => {
    const counts: Record<string, number> = {};
    Object.values(votes).forEach((rid) => {
      counts[rid] = (counts[rid] ?? 0) + 1;
    });
    return counts;
  }, [votes]);

  const winner = useMemo<Restaurant | null>(() => {
    if (restaurants.length === 0) return null;
    let win = restaurants[0];
    let max = tally[win.id] ?? 0;
    for (const r of restaurants) {
      const c = tally[r.id] ?? 0;
      if (c > max) {
        max = c;
        win = r;
      }
    }
    return win;
  }, [restaurants, tally]);

  // 친구별 경로 (winner 확정 후)
  const routes = useMemo<ParticipantRoute[]>(() => {
    if (!winner || (phase !== "decided" && phase !== "live")) return [];
    return friends.map((f) =>
      estimateRoute(f.id, { lat: f.lat, lng: f.lng }, winner!, modes[f.id] ?? "car")
    );
  }, [friends, winner, modes, phase]);

  const maxEta = useMemo(
    () => routes.reduce((m, r) => Math.max(m, r.durationMinutes), 1),
    [routes]
  );

  // 시뮬레이션 위치 보간
  const livePositions = useMemo<Record<string, Coordinates>>(() => {
    if (phase !== "live") return {};
    const pos: Record<string, Coordinates> = {};
    routes.forEach((r) => {
      const eta = r.durationMinutes || 1;
      const t = Math.min(1, (progress * maxEta) / eta);
      pos[r.participantId] = interpolate(r.path[0], r.path[r.path.length - 1], t);
    });
    return pos;
  }, [phase, routes, progress, maxEta]);

  // 애니메이션 루프
  useEffect(() => {
    if (!playing) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      startTsRef.current = null;
      return;
    }
    const tick = (ts: number) => {
      if (startTsRef.current === null) {
        startTsRef.current = ts - progress * ANIM_MS;
      }
      const elapsed = ts - startTsRef.current;
      const p = Math.min(1, elapsed / ANIM_MS);
      setProgress(p);
      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setPlaying(false);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const startSimulation = () => {
    setPhase("live");
    setProgress(0);
    startTsRef.current = null;
    setPlaying(true);
  };
  const resetSimulation = () => {
    setPlaying(false);
    setProgress(0);
    startTsRef.current = null;
  };

  const selectedId = winner?.id;

  return (
    <main
      style={{
        display: "grid",
        gridTemplateColumns: "360px 1fr",
        height: "100vh",
        gap: "1px",
        background: "#2a2d35",
      }}
    >
      <section style={{ background: "#0f1117", overflowY: "auto" }}>
        <Panel
          phase={phase}
          friends={friends}
          prefInput={prefInput}
          setPrefInput={setPrefInput}
          onRecommend={handleRecommend}
          isLoading={isLoading}
          error={error}
          restaurants={restaurants}
          votes={votes}
          setVotes={setVotes}
          tally={tally}
          activeFriend={activeFriend}
          setActiveFriend={setActiveFriend}
          winner={winner}
          onDecide={() => setPhase("decided")}
          modes={modes}
          setModes={setModes}
          routes={routes}
          onStart={startSimulation}
          onReset={resetSimulation}
          playing={playing}
          progress={progress}
        />
      </section>
      <section style={{ background: "#0f1117", overflow: "hidden" }}>
        <KakaoMap
          participants={friends}
          centroid={centroid}
          restaurants={restaurants}
          selectedId={selectedId}
          routes={routes}
          livePositions={livePositions}
          onSelectRestaurant={(id) => {
            if (phase === "recommended" && activeFriend) {
              setVotes((v) => ({ ...v, [activeFriend]: id }));
            }
          }}
        />
      </section>
    </main>
  );
}

// ───────────────────── 좌측 패널 ─────────────────────

interface PanelProps {
  phase: Phase;
  friends: typeof MOCK_FRIENDS;
  prefInput: string;
  setPrefInput: (v: string) => void;
  onRecommend: () => void;
  isLoading: boolean;
  error: string | null;
  restaurants: Restaurant[];
  votes: Record<string, string>;
  setVotes: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  tally: Record<string, number>;
  activeFriend: string | null;
  setActiveFriend: (id: string | null) => void;
  winner: Restaurant | null;
  onDecide: () => void;
  modes: Record<string, RouteMode>;
  setModes: React.Dispatch<React.SetStateAction<Record<string, RouteMode>>>;
  routes: ParticipantRoute[];
  onStart: () => void;
  onReset: () => void;
  playing: boolean;
  progress: number;
}

const muted = "#9aa0a6";
const border = "1px solid #2a2d35";

function Panel(p: PanelProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <header style={{ padding: "1rem 1.25rem", borderBottom: border }}>
        <h1 style={{ fontSize: "1.125rem", fontWeight: 700 }}>MeetPilot</h1>
        <p style={{ fontSize: "0.8rem", color: muted, marginTop: "0.25rem" }}>
          친구들 중간지점에서 만날 곳을 AI가 추천하고 길까지 안내
        </p>
      </header>

      <div style={{ padding: "1rem 1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
        {/* 친구 목록 */}
        <section>
          <SectionLabel>참여 친구 {p.friends.length}명</SectionLabel>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginTop: "0.5rem" }}>
            {p.friends.map((f) => (
              <span
                key={f.id}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  padding: "0.25rem 0.6rem",
                  borderRadius: "999px",
                  border,
                  fontSize: "0.8rem",
                }}
              >
                <span style={{ width: 9, height: 9, borderRadius: "50%", background: f.color }} />
                {f.name}
              </span>
            ))}
          </div>
        </section>

        {/* 선호 + 추천 */}
        {(p.phase === "idle" || p.phase === "recommended") && (
          <section>
            <SectionLabel>음식/분위기 선호</SectionLabel>
            <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
              <input
                value={p.prefInput}
                onChange={(e) => p.setPrefInput(e.target.value)}
                placeholder="예: 고기, 조용한"
                style={inputStyle}
              />
              <button onClick={p.onRecommend} disabled={p.isLoading} style={primaryBtn(p.isLoading)}>
                {p.isLoading ? "추천 중..." : "AI 추천"}
              </button>
            </div>
            {p.error && (
              <p style={{ color: "#e2685f", fontSize: "0.8rem", marginTop: "0.5rem" }}>{p.error}</p>
            )}
          </section>
        )}

        {/* 추천 결과 + 투표 */}
        {p.restaurants.length > 0 && (
          <section>
            <SectionLabel>
              추천 장소 · {p.phase === "recommended" ? "투표하세요" : "투표 결과"}
            </SectionLabel>
            {p.phase === "recommended" && (
              <p style={{ fontSize: "0.75rem", color: muted, margin: "0.35rem 0" }}>
                친구를 고른 뒤 식당을 누르면 그 친구의 표가 바뀝니다.
              </p>
            )}
            {p.phase === "recommended" && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem", marginBottom: "0.5rem" }}>
                {p.friends.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => p.setActiveFriend(f.id === p.activeFriend ? null : f.id)}
                    style={{
                      padding: "0.2rem 0.55rem",
                      borderRadius: "999px",
                      fontSize: "0.75rem",
                      border: `1px solid ${p.activeFriend === f.id ? f.color : "#2a2d35"}`,
                      background: p.activeFriend === f.id ? "rgba(255,255,255,0.06)" : "#1a1d24",
                      color: "#e8eaed",
                    }}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              {p.restaurants.map((r) => {
                const count = p.tally[r.id] ?? 0;
                const isWinner = p.winner?.id === r.id;
                return (
                  <div
                    key={r.id}
                    onClick={() => {
                      if (p.phase === "recommended" && p.activeFriend) {
                        p.setVotes((v) => ({ ...v, [p.activeFriend!]: r.id }));
                      }
                    }}
                    style={{
                      padding: "0.6rem 0.75rem",
                      borderRadius: "0.625rem",
                      border: `1px solid ${isWinner ? "#ffd400" : "#2a2d35"}`,
                      background: "#1a1d24",
                      cursor: p.phase === "recommended" && p.activeFriend ? "pointer" : "default",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                      <span style={{ fontWeight: 600, fontSize: "0.9rem" }}>{r.name}</span>
                      <span style={{ fontSize: "0.8rem", color: "#ffd400" }}>
                        {"●".repeat(count) || "—"} {count}표
                      </span>
                    </div>
                    <div style={{ fontSize: "0.75rem", color: muted, marginTop: "0.2rem" }}>
                      {r.category ? `${r.category.split(">").pop()?.trim()} · ` : ""}
                      {r.address}
                    </div>
                  </div>
                );
              })}
            </div>
            {p.phase === "recommended" && (
              <button onClick={p.onDecide} style={{ ...primaryBtn(false), width: "100%", marginTop: "0.75rem" }}>
                투표 마감 · 경로 보기 →
              </button>
            )}
          </section>
        )}

        {/* 경로 + 모드 선택 + 시뮬레이션 */}
        {(p.phase === "decided" || p.phase === "live") && p.winner && (
          <section>
            <SectionLabel>가는 길 · 목적지 {p.winner.name}</SectionLabel>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", marginTop: "0.5rem" }}>
              {p.friends.map((f) => {
                const route = p.routes.find((r) => r.participantId === f.id);
                const mode = p.modes[f.id] ?? "car";
                return (
                  <div key={f.id} style={{ padding: "0.5rem 0.6rem", borderRadius: "0.5rem", border, background: "#1a1d24" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                      <span style={{ width: 9, height: 9, borderRadius: "50%", background: f.color }} />
                      <span style={{ fontWeight: 600, fontSize: "0.85rem" }}>{f.name}</span>
                      <span style={{ marginLeft: "auto", fontSize: "0.8rem", color: muted }}>
                        {route ? `약 ${route.durationMinutes}분 · ${(route.distanceMeters / 1000).toFixed(1)}km` : ""}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: "0.3rem", marginTop: "0.4rem", alignItems: "center" }}>
                      {(["car", "transit", "walk"] as RouteMode[]).map((m) => (
                        <button
                          key={m}
                          onClick={() => p.setModes((prev) => ({ ...prev, [f.id]: m }))}
                          style={{
                            padding: "0.15rem 0.5rem",
                            borderRadius: "0.4rem",
                            fontSize: "0.72rem",
                            border: `1px solid ${mode === m ? "#4f8cff" : "#2a2d35"}`,
                            background: mode === m ? "rgba(79,140,255,0.15)" : "#0f1117",
                            color: "#e8eaed",
                          }}
                        >
                          {MODE_LABEL[m]}
                        </button>
                      ))}
                      <a
                        href={kakaoRouteLink(f.name, { lat: f.lat, lng: f.lng }, p.winner!.name, p.winner!)}
                        target="_blank"
                        rel="noreferrer"
                        style={{ marginLeft: "auto", fontSize: "0.72rem", color: "#4f8cff" }}
                      >
                        카카오맵 길찾기 ↗
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem", alignItems: "center" }}>
              <button onClick={p.onStart} style={primaryBtn(false)}>
                {p.phase === "live" ? "다시 재생" : "실시간 이동 보기 ▶"}
              </button>
              {p.phase === "live" && (
                <button onClick={p.onReset} style={secondaryBtn}>
                  리셋
                </button>
              )}
            </div>
            {p.phase === "live" && (
              <div style={{ marginTop: "0.6rem" }}>
                <div style={{ height: 6, borderRadius: 3, background: "#2a2d35", overflow: "hidden" }}>
                  <div style={{ width: `${Math.round(p.progress * 100)}%`, height: "100%", background: "#4f8cff" }} />
                </div>
                <p style={{ fontSize: "0.72rem", color: muted, marginTop: "0.3rem" }}>
                  {p.progress >= 1 ? "모두 도착!" : `이동 중... ${Math.round(p.progress * 100)}%`}
                </p>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p style={{ fontSize: "0.7rem", fontWeight: 600, letterSpacing: "0.05em", color: muted, textTransform: "uppercase" }}>
      {children}
    </p>
  );
}

const inputStyle: React.CSSProperties = {
  flex: 1,
  padding: "0.55rem 0.75rem",
  borderRadius: "0.5rem",
  border: "1px solid #2a2d35",
  background: "#1a1d24",
  color: "#e8eaed",
  fontSize: "0.85rem",
};

function primaryBtn(disabled: boolean): React.CSSProperties {
  return {
    padding: "0.55rem 0.9rem",
    borderRadius: "0.5rem",
    border: "none",
    background: "#4f8cff",
    color: "#fff",
    fontSize: "0.85rem",
    fontWeight: 600,
    opacity: disabled ? 0.5 : 1,
    whiteSpace: "nowrap",
  };
}

const secondaryBtn: React.CSSProperties = {
  padding: "0.55rem 0.9rem",
  borderRadius: "0.5rem",
  border: "1px solid #2a2d35",
  background: "#1a1d24",
  color: "#e8eaed",
  fontSize: "0.85rem",
};
