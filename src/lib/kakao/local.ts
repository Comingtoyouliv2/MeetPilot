import type { Restaurant } from "@/types/restaurant";

interface SearchRestaurantsParams {
  query: string;
  lat?: number;
  lng?: number;
  /** 중심 좌표로부터 반경(미터, 최대 20000). lat/lng와 함께 사용 */
  radius?: number;
  /** lat/lng 기준 정렬. 중간지점 근처 우선이면 "distance" */
  sort?: "accuracy" | "distance";
  size?: number;
}

export async function searchRestaurants({
  query,
  lat,
  lng,
  radius,
  sort,
  size = 5,
}: SearchRestaurantsParams): Promise<Restaurant[]> {
  const apiKey = process.env.KAKAO_REST_API_KEY;
  if (!apiKey) {
    console.warn("[kakao/local] KAKAO_REST_API_KEY is not set, returning empty list");
    return [];
  }

  const params = new URLSearchParams({
    query,
    size: String(size),
    // 음식점 카테고리로 한정
    category_group_code: "FD6",
  });
  if (lat !== undefined && lng !== undefined) {
    params.set("x", String(lng));
    params.set("y", String(lat));
    if (radius !== undefined) params.set("radius", String(Math.min(radius, 20000)));
    if (sort) params.set("sort", sort);
  }

  const response = await fetch(
    `https://dapi.kakao.com/v2/local/search/keyword.json?${params}`,
    {
      headers: { Authorization: `KakaoAK ${apiKey}` },
    }
  );

  if (!response.ok) {
    throw new Error(`Kakao local search failed: ${response.status}`);
  }

  const data = await response.json();

  return (data.documents ?? []).map(
    (doc: {
      id: string;
      place_name: string;
      address_name: string;
      road_address_name?: string;
      x: string;
      y: string;
      category_name?: string;
      phone?: string;
      place_url?: string;
    }): Restaurant => ({
      id: doc.id,
      name: doc.place_name,
      address: doc.road_address_name || doc.address_name,
      lat: parseFloat(doc.y),
      lng: parseFloat(doc.x),
      category: doc.category_name,
      phone: doc.phone,
      reservationUrl: doc.place_url,
    })
  );
}
