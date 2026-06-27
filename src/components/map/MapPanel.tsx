"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Restaurant } from "@/types/restaurant";
import type { Coordinates, RouteInfo } from "@/types/transport";
import { KakaoMap } from "./KakaoMap";
import { RouteInfoPanel } from "./RouteInfo";
import { MOCK_ORIGIN, MOCK_RESTAURANTS } from "@/lib/kakao/mock";

export interface MapPanelProps {
  /** 추천 식당. 통합 시 /api/restaurants 또는 LLM 추천 결과를 넘긴다. */
  restaurants?: Restaurant[];
  /** 사용자 출발 위치. 없으면 데모 mock(강남역) 사용 */
  userLocation?: Coordinates | null;
  /** 출발지 라벨 (지도 오버레이/안내문에 표시) */
  originName?: string;
  /** restaurants가 비었을 때 데모 mock으로 대체할지 (기본 true). LLM 통합 시 false */
  allowMockFallback?: boolean;
}

// 직선 거리 기반 추정 (경로 API 사용 불가 시 폴백)
function haversineMeters(a: Coordinates, b: Coordinates): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function estimateRoute(origin: Coordinates, dest: Coordinates): RouteInfo {
  // 도로 우회 보정 1.3배, 도심 평균 차량 속도 ~24km/h(=400m/분)
  const distanceMeters = Math.round(haversineMeters(origin, dest) * 1.3);
  return {
    origin,
    destination: dest,
    distanceMeters,
    durationMinutes: Math.max(1, Math.ceil(distanceMeters / 400)),
    mode: "car",
  };
}

export function MapPanel({
  restaurants,
  userLocation,
  originName,
  allowMockFallback = true,
}: MapPanelProps) {
  const hasRestaurants = !!restaurants && restaurants.length > 0;
  const places = hasRestaurants
    ? restaurants!
    : allowMockFallback
      ? MOCK_RESTAURANTS
      : [];
  const origin = userLocation ?? MOCK_ORIGIN;

  const [selectedId, setSelectedId] = useState<string | undefined>(places[0]?.id);
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [isRouteLoading, setIsRouteLoading] = useState(false);
  const [isEstimate, setIsEstimate] = useState(false);

  // 식당 목록이 바뀌면 첫 항목 선택
  useEffect(() => {
    setSelectedId(places[0]?.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places.map((p) => p.id).join(",")]);

  const selected = useMemo(
    () => places.find((p) => p.id === selectedId),
    [places, selectedId]
  );

  // 선택 변경 시 경로 정보 조회
  useEffect(() => {
    if (!selected) {
      setRoute(null);
      return;
    }
    let cancelled = false;
    const dest: Coordinates = { lat: selected.lat, lng: selected.lng };

    setIsRouteLoading(true);
    setIsEstimate(false);

    fetch("/api/transport", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ origin, destination: dest, mode: "car" }),
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: { route: RouteInfo | null }) => {
        if (cancelled) return;
        if (data.route) {
          setRoute(data.route);
          setIsEstimate(false);
        } else {
          setRoute(estimateRoute(origin, dest));
          setIsEstimate(true);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setRoute(estimateRoute(origin, dest));
        setIsEstimate(true);
      })
      .finally(() => {
        if (!cancelled) setIsRouteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selected, origin]);

  const handleSelect = useCallback((id: string) => setSelectedId(id), []);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <header style={{ padding: "1rem 1.25rem", borderBottom: "1px solid #2a2d35" }}>
        <h2 style={{ fontSize: "1.125rem", fontWeight: 600 }}>지도</h2>
        <p style={{ fontSize: "0.875rem", color: "#9aa0a6", marginTop: "0.25rem" }}>
          {places.length > 0
            ? `${originName ?? "출발지"} → 추천 장소 ${places.length}곳 경로`
            : `${originName ?? "출발지"}에서 출발 · 추천을 기다리는 중`}
        </p>
      </header>

      <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
        <KakaoMap
          restaurants={places}
          selectedId={selectedId}
          userLocation={origin}
          originName={originName}
          onSelectRestaurant={handleSelect}
        />
      </div>

      <RouteInfoPanel
        route={route}
        destinationName={selected?.name}
        isLoading={isRouteLoading}
        isEstimate={isEstimate}
      />

      <ul
        style={{
          listStyle: "none",
          maxHeight: "30%",
          overflowY: "auto",
          padding: "0.5rem 0.75rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.5rem",
          borderTop: "1px solid #2a2d35",
        }}
      >
        {places.length === 0 && (
          <li style={{ padding: "0.75rem", fontSize: "0.85rem", color: "#9aa0a6" }}>
            왼쪽 채팅에서 모임 정보를 말하면 AI가 장소를 추천하고 여기에 경로가 표시됩니다.
          </li>
        )}
        {places.map((r) => {
          const active = r.id === selectedId;
          return (
            <li key={r.id}>
              <button
                onClick={() => handleSelect(r.id)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  padding: "0.6rem 0.75rem",
                  borderRadius: "0.625rem",
                  border: `1px solid ${active ? "#4f8cff" : "#2a2d35"}`,
                  background: active ? "rgba(79,140,255,0.12)" : "#1a1d24",
                  color: "#e8eaed",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.2rem",
                }}
              >
                <span style={{ fontWeight: 600, fontSize: "0.9rem" }}>{r.name}</span>
                <span style={{ fontSize: "0.78rem", color: "#9aa0a6" }}>{r.address}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
