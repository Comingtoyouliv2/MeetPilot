import type { Restaurant } from "@/types/restaurant";
import type { Coordinates } from "@/types/transport";
import { getOpenAIClient } from "./client";

interface RecommendParams {
  centroid: Coordinates;
  preferences: string[];
  count?: number;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

// REST 키가 없을 때 사용하는 LLM 기반 추천.
// 중간지점 좌표 근처의 "실제로 존재하는 유명한" 식당을 좌표와 함께 추천한다.
export async function recommendRestaurantsLLM({
  centroid,
  preferences,
  count = 3,
}: RecommendParams): Promise<Restaurant[]> {
  const client = getOpenAIClient();

  const prefText = preferences.length > 0 ? preferences.join(", ") : "특별한 제약 없음";

  const system = `당신은 한국 지역 맛집 추천 전문가입니다.
주어진 중심 좌표(위도, 경도) 근처에 "실제로 존재하는" 유명한 식당 ${count}곳을 추천하세요.
- 중심 좌표가 산/강/공원 등이면 도보~차로 갈 수 있는 가장 가까운 번화가의 유명 식당을 고릅니다.
- 각 식당은 정확한 도로명 주소와 위경도(lat, lng, 소수점 6자리 수준)를 포함해야 합니다.
- 사용자 선호: ${prefText}

반드시 아래 JSON만 출력 (다른 텍스트 금지):
{
  "restaurants": [
    { "name": "상호명", "address": "도로명 주소", "lat": number, "lng": number, "category": "음식 카테고리", "reason": "추천 이유 한 줄" }
  ]
}`;

  const user = `중심 좌표: 위도 ${centroid.lat.toFixed(6)}, 경도 ${centroid.lng.toFixed(6)} 근처에서 ${count}곳 추천해줘.`;

  const completion = await client.chat.completions.create({
    model: "gpt-4o",
    temperature: 0.5,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  });

  const raw = completion.choices[0]?.message?.content ?? "{}";
  let parsed: { restaurants?: unknown };
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = {};
  }

  const list = Array.isArray(parsed.restaurants) ? parsed.restaurants : [];
  return list
    .map((item, i): Restaurant | null => {
      const r = item as Record<string, unknown>;
      if (typeof r.name !== "string" || !isFiniteNumber(r.lat) || !isFiniteNumber(r.lng)) {
        return null;
      }
      return {
        id: `llm-${i}`,
        name: r.name,
        address: typeof r.address === "string" ? r.address : "",
        lat: r.lat,
        lng: r.lng,
        category: typeof r.category === "string" ? r.category : undefined,
      };
    })
    .filter((r): r is Restaurant => r !== null);
}
