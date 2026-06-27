import { NextResponse } from "next/server";
import { generateMeetingResponse, type ChatMessageInput } from "@/lib/llm/respond";

export async function POST(request: Request) {
  try {
    const { messages } = await request.json();

    if (!Array.isArray(messages)) {
      return NextResponse.json(
        { error: "messages array is required" },
        { status: 400 }
      );
    }

    const { reply, plan } = await generateMeetingResponse(
      messages as ChatMessageInput[]
    );

    return NextResponse.json({ reply, plan });
  } catch (error) {
    console.error("[api/chat]", error);
    const message =
      error instanceof Error && error.message.includes("OPENAI_API_KEY")
        ? "OPENAI_API_KEY가 설정되지 않았습니다 (.env.local 확인)"
        : "Failed to process chat";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
