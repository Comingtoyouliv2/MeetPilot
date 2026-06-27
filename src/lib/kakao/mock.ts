import type { Restaurant } from "@/types/restaurant";
import type { Coordinates } from "@/types/transport";
import type { Participant } from "@/types/group";

// 그룹 데모용 하드코딩 친구 위치 (서울 곳곳).
// 실제 프로덕트에서는 각 유저가 자기 위치를 공유한다.
export const MOCK_FRIENDS: Participant[] = [
  { id: "f1", name: "지수", lat: 37.557192, lng: 126.924618, color: "#E24B4A", preferences: ["고기"] },
  { id: "f2", name: "민준", lat: 37.513272, lng: 127.100170, color: "#378ADD", preferences: ["한식"] },
  { id: "f3", name: "서연", lat: 37.497942, lng: 127.027621, color: "#1D9E75", preferences: ["분위기"] },
  { id: "f4", name: "도윤", lat: 37.461129, lng: 127.034638, color: "#C2974B", preferences: ["가성비"] },
];

// 단독 데모/통합 전 화면 확인용 mock 데이터.
// 실제 통합 시에는 /api/restaurants 응답(Restaurant[])과
// useLocation 훅의 좌표로 대체된다. (수연 page.tsx 배선)

// 데모 시나리오: "강남 7시 4명 회식" 출발지 = 강남역
export const MOCK_ORIGIN: Coordinates = { lat: 37.497942, lng: 127.027621 };

export const MOCK_RESTAURANTS: Restaurant[] = [
  {
    id: "mock-1",
    name: "강남 참숯불갈비",
    address: "서울 강남구 테헤란로 134",
    lat: 37.500608,
    lng: 127.036376,
    category: "음식점 > 한식 > 육류,고기",
    phone: "02-1234-5678",
    reservationUrl: "https://place.map.kakao.com/",
  },
  {
    id: "mock-2",
    name: "도산 숙성 한우",
    address: "서울 강남구 압구정로 209",
    lat: 37.523486,
    lng: 127.034037,
    category: "음식점 > 한식 > 육류,고기",
    phone: "02-2345-6789",
    reservationUrl: "https://place.map.kakao.com/",
  },
  {
    id: "mock-3",
    name: "논현 프리미엄 삼겹",
    address: "서울 강남구 논현로 645",
    lat: 37.511021,
    lng: 127.021867,
    category: "음식점 > 한식 > 육류,고기",
    phone: "02-3456-7890",
    reservationUrl: "https://place.map.kakao.com/",
  },
];
