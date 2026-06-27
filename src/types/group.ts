import type { Coordinates } from "./transport";

export interface Participant {
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** 지도 마커/경로 색상 (#RRGGBB) */
  color: string;
  /** 개인 선호 (음식/분위기 등) */
  preferences?: string[];
}

export type RouteMode = "car" | "transit" | "walk";

export interface ParticipantRoute {
  participantId: string;
  mode: RouteMode;
  durationMinutes: number;
  distanceMeters: number;
  /** 폴리라인 좌표 (출발 → 도착). 실제 도로 또는 직선 */
  path: Coordinates[];
  /** 실제 경로 API 대신 추정치인지 */
  isEstimate: boolean;
}

export interface Vote {
  participantId: string;
  restaurantId: string;
}
