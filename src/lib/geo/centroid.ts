import type { Coordinates } from "@/types/transport";

// 좌표들의 산술 평균(무게중심). 정확도를 위해 LLM이 아닌 코드로 계산한다.
export function computeCentroid(points: Coordinates[]): Coordinates {
  if (points.length === 0) {
    // 기본값: 서울시청
    return { lat: 37.566826, lng: 126.9786567 };
  }
  const sum = points.reduce(
    (acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }),
    { lat: 0, lng: 0 }
  );
  return {
    lat: sum.lat / points.length,
    lng: sum.lng / points.length,
  };
}

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(a: Coordinates, b: Coordinates): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}
