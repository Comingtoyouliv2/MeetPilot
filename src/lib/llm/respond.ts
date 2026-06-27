import type { MeetingPlan } from "@/types/plan";
import { getOpenAIClient } from "./client";
import { CHAT_SYSTEM_PROMPT } from "./prompts";

export interface ChatMessageInput {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ChatResult {
  reply: string;
  plan: Partial<MeetingPlan>;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

// 모델 출력이 형식을 어겨도 안전하게 정규화한다.
function normalizePlan(raw: unknown): Partial<MeetingPlan> {
  const plan = (raw ?? {}) as Record<string, unknown>;
  const result: Partial<MeetingPlan> = {};

  const when = plan.when as Record<string, unknown> | null | undefined;
  if (when && typeof when.date === "string" && typeof when.time === "string") {
    result.when = { date: when.date, time: when.time };
  }

  const where = plan.where as Record<string, unknown> | null | undefined;
  if (
    where &&
    typeof where.name === "string" &&
    isFiniteNumber(where.lat) &&
    isFiniteNumber(where.lng)
  ) {
    result.where = {
      name: where.name,
      address: typeof where.address === "string" ? where.address : "",
      lat: where.lat,
      lng: where.lng,
    };
  }

  const participants = plan.participants as Record<string, unknown> | null | undefined;
  result.participants = {
    count: isFiniteNumber(participants?.count) ? (participants!.count as number) : 0,
    preferences: Array.isArray(participants?.preferences)
      ? (participants!.preferences as unknown[]).filter(
          (p): p is string => typeof p === "string"
        )
      : undefined,
  };

  const status = plan.status;
  const validStatus =
    status === "collecting" || status === "searching" || status === "confirmed"
      ? status
      : undefined;
  // where가 없으면 confirmed일 수 없다 (지도에 표시할 좌표가 없으므로)
  if (!result.where) {
    result.status = validStatus === "confirmed" ? "searching" : (validStatus ?? "collecting");
  } else {
    result.status = validStatus ?? "confirmed";
  }

  return result;
}

export async function generateMeetingResponse(
  messages: ChatMessageInput[]
): Promise<ChatResult> {
  const client = getOpenAIClient();

  const today = new Date().toISOString().slice(0, 10);

  const completion = await client.chat.completions.create({
    model: "gpt-4o",
    temperature: 0.5,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: CHAT_SYSTEM_PROMPT },
      { role: "system", content: `참고: 오늘 날짜는 ${today} 입니다. "이번 토요일" 같은 상대 날짜는 이 기준으로 계산하세요.` },
      ...messages.map((m) => ({
        role: m.role === "system" ? ("user" as const) : m.role,
        content: m.content,
      })),
    ],
  });

  const rawContent = completion.choices[0]?.message?.content ?? "{}";

  let parsed: { reply?: unknown; plan?: unknown };
  try {
    parsed = JSON.parse(rawContent);
  } catch {
    parsed = {};
  }

  return {
    reply:
      typeof parsed.reply === "string" && parsed.reply.trim()
        ? parsed.reply
        : "죄송해요, 다시 한 번 말씀해 주시겠어요?",
    plan: normalizePlan(parsed.plan),
  };
}
