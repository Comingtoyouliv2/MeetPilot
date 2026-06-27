"use client";

import { useEffect, useRef } from "react";
import type { Restaurant } from "@/types/restaurant";
import type { Coordinates } from "@/types/transport";
import type { Participant, ParticipantRoute } from "@/types/group";

const KAKAO_JS_KEY = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;

// SDK는 페이지당 한 번만 로드한다.
let sdkPromise: Promise<void> | null = null;

function loadKakaoSdk(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Kakao SDK can only load in the browser"));
  }
  if (window.kakao?.maps) {
    return Promise.resolve();
  }
  if (sdkPromise) {
    return sdkPromise;
  }

  sdkPromise = new Promise<void>((resolve, reject) => {
    if (!KAKAO_JS_KEY) {
      reject(new Error("NEXT_PUBLIC_KAKAO_JS_KEY is not set"));
      return;
    }

    const onReady = () => window.kakao.maps.load(() => resolve());

    const existing = document.getElementById("kakao-sdk") as HTMLScriptElement | null;
    if (existing) {
      if (window.kakao?.maps) onReady();
      else existing.addEventListener("load", onReady);
      return;
    }

    const script = document.createElement("script");
    script.id = "kakao-sdk";
    script.async = true;
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_JS_KEY}&autoload=false`;
    script.onload = onReady;
    script.onerror = () => reject(new Error("Failed to load Kakao Maps SDK"));
    document.head.appendChild(script);
  });

  return sdkPromise;
}

export interface KakaoMapProps {
  center?: Coordinates;
  /** 추천 식당 마커 */
  restaurants?: Restaurant[];
  /** 선택/선정된 식당 id (강조 + InfoWindow) */
  selectedId?: string;
  onSelectRestaurant?: (id: string) => void;

  /** 단일 출발지 (단일 추천 플로우 호환용) */
  userLocation?: Coordinates | null;
  originName?: string;

  /** 그룹 플로우: 친구 마커들 */
  participants?: Participant[];
  /** 그룹 플로우: 중간지점 */
  centroid?: Coordinates | null;
  /** 그룹 플로우: 친구별 경로 폴리라인 */
  routes?: ParticipantRoute[];
  /** 시뮬레이션: 친구 현재 위치(보간값). 있으면 친구 마커를 여기로 이동 */
  livePositions?: Record<string, Coordinates>;
}

const SEOUL_CENTER: Coordinates = { lat: 37.566826, lng: 126.9786567 };

function participantContent(name: string, color: string): string {
  return `<div style="display:flex;flex-direction:column;align-items:center;transform:translateY(-2px);">
    <div style="background:${color};color:#fff;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.35);">${name}</div>
    <div style="width:11px;height:11px;background:${color};border:2px solid #fff;border-radius:50%;margin-top:1px;box-shadow:0 1px 3px rgba(0,0,0,.4);"></div>
  </div>`;
}

export function KakaoMap({
  center,
  restaurants = [],
  selectedId,
  onSelectRestaurant,
  userLocation,
  originName,
  participants = [],
  centroid,
  routes = [],
  livePositions,
}: KakaoMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<kakao.maps.Map | null>(null);

  const restaurantMarkersRef = useRef<kakao.maps.Marker[]>([]);
  const infoWindowRef = useRef<kakao.maps.InfoWindow | null>(null);
  const centroidOverlayRef = useRef<kakao.maps.CustomOverlay | null>(null);
  const originOverlayRef = useRef<kakao.maps.CustomOverlay | null>(null);
  const participantOverlaysRef = useRef<Map<string, kakao.maps.CustomOverlay>>(new Map());
  const polylinesRef = useRef<kakao.maps.Polyline[]>([]);

  const onSelectRef = useRef(onSelectRestaurant);
  onSelectRef.current = onSelectRestaurant;
  const isReadyRef = useRef(false);

  // 1. 지도 초기화
  useEffect(() => {
    let cancelled = false;
    loadKakaoSdk()
      .then(() => {
        if (cancelled || !containerRef.current) return;
        const start = center ?? participants[0] ?? restaurants[0] ?? SEOUL_CENTER;
        mapRef.current = new window.kakao.maps.Map(containerRef.current, {
          center: new window.kakao.maps.LatLng(start.lat, start.lng),
          level: 6,
        });
        mapRef.current.addControl(
          new window.kakao.maps.ZoomControl(),
          window.kakao.maps.ControlPosition.RIGHT
        );
        isReadyRef.current = true;
        drawStatic();
      })
      .catch((err: Error) => {
        console.error("[KakaoMap]", err);
        if (errorRef.current) {
          errorRef.current.style.display = "flex";
          errorRef.current.textContent = err.message.includes("KAKAO_JS_KEY")
            ? "NEXT_PUBLIC_KAKAO_JS_KEY가 설정되지 않았습니다 (.env.local 확인)"
            : "지도를 불러오지 못했습니다. 카카오 콘솔에 현재 도메인이 등록됐는지 확인하세요.";
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. 정적 레이어 갱신 (마커/경로). fitBounds 포함.
  useEffect(() => {
    drawStatic();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [participants, centroid, restaurants, selectedId, routes, userLocation, originName, center]);

  // 3. 시뮬레이션: 친구 마커만 이동 (refit 없음)
  useEffect(() => {
    if (!livePositions || !window.kakao?.maps) return;
    for (const [id, pos] of Object.entries(livePositions)) {
      const overlay = participantOverlaysRef.current.get(id);
      overlay?.setPosition(new window.kakao.maps.LatLng(pos.lat, pos.lng));
    }
  }, [livePositions]);

  function clearStatic() {
    restaurantMarkersRef.current.forEach((m) => m.setMap(null));
    restaurantMarkersRef.current = [];
    infoWindowRef.current?.close();
    infoWindowRef.current = null;
    centroidOverlayRef.current?.setMap(null);
    centroidOverlayRef.current = null;
    originOverlayRef.current?.setMap(null);
    originOverlayRef.current = null;
    participantOverlaysRef.current.forEach((o) => o.setMap(null));
    participantOverlaysRef.current.clear();
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
  }

  function drawStatic() {
    const map = mapRef.current;
    if (!map || !isReadyRef.current || !window.kakao?.maps) return;
    const kakao = window.kakao;

    clearStatic();

    const bounds = new kakao.maps.LatLngBounds();
    let hasPoint = false;
    const extend = (c: Coordinates) => {
      bounds.extend(new kakao.maps.LatLng(c.lat, c.lng));
      hasPoint = true;
    };

    // 친구 경로 폴리라인 (마커보다 아래)
    routes.forEach((route) => {
      const participant = participants.find((p) => p.id === route.participantId);
      const color = participant?.color ?? "#4f8cff";
      const path = route.path.map((c) => new kakao.maps.LatLng(c.lat, c.lng));
      if (path.length < 2) return;
      const line = new kakao.maps.Polyline({
        path,
        strokeWeight: 4,
        strokeColor: color,
        strokeOpacity: route.isEstimate ? 0.55 : 0.85,
        strokeStyle: route.isEstimate ? "shortdash" : "solid",
      });
      line.setMap(map);
      polylinesRef.current.push(line);
      route.path.forEach(extend);
    });

    // 친구 마커
    participants.forEach((p) => {
      const start = livePositions?.[p.id] ?? { lat: p.lat, lng: p.lng };
      const overlay = new kakao.maps.CustomOverlay({
        position: new kakao.maps.LatLng(start.lat, start.lng),
        content: participantContent(p.name, p.color),
        yAnchor: 1,
        zIndex: 4,
      });
      overlay.setMap(map);
      participantOverlaysRef.current.set(p.id, overlay);
      extend({ lat: p.lat, lng: p.lng });
    });

    // 단일 출발지 (단일 플로우 호환)
    if (userLocation) {
      const label = originName ? `출발 · ${originName}` : "출발";
      const overlay = new kakao.maps.CustomOverlay({
        position: new kakao.maps.LatLng(userLocation.lat, userLocation.lng),
        yAnchor: 1.3,
        zIndex: 3,
        content: `<div style="padding:4px 9px;background:#4f8cff;color:#fff;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,0.3);">${label}</div>`,
      });
      overlay.setMap(map);
      originOverlayRef.current = overlay;
      extend(userLocation);
    }

    // 중간지점
    if (centroid) {
      const overlay = new kakao.maps.CustomOverlay({
        position: new kakao.maps.LatLng(centroid.lat, centroid.lng),
        yAnchor: 1.2,
        zIndex: 3,
        content:
          '<div style="padding:3px 9px;background:#ffd400;color:#1a1a1a;border-radius:6px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.3);">★ 중간지점</div>',
      });
      overlay.setMap(map);
      centroidOverlayRef.current = overlay;
      extend(centroid);
    }

    // 식당 마커
    restaurants.forEach((r) => {
      const pos = new kakao.maps.LatLng(r.lat, r.lng);
      const isSelected = r.id === selectedId;
      const marker = new kakao.maps.Marker({
        position: pos,
        map,
        title: r.name,
        zIndex: isSelected ? 6 : 2,
      });
      kakao.maps.event.addListener(marker, "click", () => onSelectRef.current?.(r.id));
      if (isSelected) {
        infoWindowRef.current = new kakao.maps.InfoWindow({
          zIndex: 7,
          content: `<div style="padding:6px 10px;font-size:12px;font-weight:600;color:#1a1a1a;white-space:nowrap;">${r.name}</div>`,
        });
        infoWindowRef.current.open(map, marker);
      }
      restaurantMarkersRef.current.push(marker);
      extend({ lat: r.lat, lng: r.lng });
    });

    // 화면 맞춤
    if (center) {
      map.setCenter(new kakao.maps.LatLng(center.lat, center.lng));
    } else if (hasPoint && !bounds.isEmpty()) {
      map.setBounds(bounds);
    }
  }

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      <div
        ref={errorRef}
        style={{
          display: "none",
          position: "absolute",
          inset: 0,
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "1.5rem",
          background: "#1a1d24",
          color: "#9aa0a6",
          fontSize: "0.875rem",
          lineHeight: 1.6,
        }}
      />
    </div>
  );
}
