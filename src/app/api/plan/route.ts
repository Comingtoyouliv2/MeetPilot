import { NextResponse } from "next/server";
import type { Coordinates } from "@/types/transport";
import type { Restaurant } from "@/types/restaurant";
import { computeCentroid } from "@/lib/geo/centroid";
import { searchRestaurants } from "@/lib/kakao/local";
import { recommendRestaurantsLLM } from "@/lib/llm/recommend";

interface PlanRequest {
  participants?: Coordinates[];
  preferences?: string[];
  count?: number;
}

// 그룹 모임 오케스트레이션:
// 친구 좌표 → 중간지점 계산 → 근처 유명 식당 추천.
// KAKAO_REST_API_KEY가 있으면 카카오 Local 검색, 없으면 LLM 추천으로 fallback.
export async function POST(request: Request) {
  try {
    const { participants, preferences = [], count = 3 }: PlanRequest =
      await request.json();

    if (!Array.isArray(participants) || participants.length === 0) {
      return NextResponse.json(
        { error: "participants (coordinates) are required" },
        { status: 400 }
      );
    }

    const centroid = computeCentroid(participants);

    let restaurants: Restaurant[] = [];
    let source: "kakao" | "llm" = "kakao";

    if (process.env.KAKAO_REST_API_KEY) {
      const query = preferences[0] ?? "맛집";
      restaurants = await searchRestaurants({
        query,
        lat: centroid.lat,
        lng: centroid.lng,
        radius: 5000,
        sort: "distance",
        size: count,
      });
    }

    // 키가 없거나 결과가 비면 LLM 추천
    if (restaurants.length === 0) {
      source = "llm";
      restaurants = await recommendRestaurantsLLM({ centroid, preferences, count });
    }

    return NextResponse.json({ centroid, restaurants, source });
  } catch (error) {
    console.error("[api/plan]", error);
    const message =
      error instanceof Error && error.message.includes("OPENAI_API_KEY")
        ? "OPENAI_API_KEY가 설정되지 않았습니다 (.env.local 확인)"
        : "Failed to create plan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
