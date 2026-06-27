import type { Coordinates } from "@/types/transport";

// 데모 고정 출발지: 서울 AI 허브 (서울특별시 서초구 태봉로 108)
export const SEOUL_AI_HUB = {
  name: "서울 AI 허브",
  address: "서울특별시 서초구 태봉로 108",
  lat: 37.461129,
  lng: 127.034638,
} satisfies Coordinates & { name: string; address: string };
