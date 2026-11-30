import { guard } from "@/lib/ctx";
import { NextResponse } from "next/server";
import { newId, now, store } from "@/lib/store";
import { Message } from "@/lib/types";

/** 대화 계속하기 / 멈추기 */
async function handlePOST(req: Request) {
  const { action } = await req.json();
  if (action !== "continue" && action !== "stop") return NextResponse.json({ error: "bad action" }, { status: 400 });
  const m: Message = {
    id: newId(),
    sender: "system",
    text: action === "continue" ? "▶ 대표님이 대화를 이어가게 했어요" : "⏹ 대표님이 대화를 멈췄어요",
    kind: action,
    role: null,
    post_id: null,
    state: null,
    created_at: now(),
  };
  await store().addMessage(m);
  return NextResponse.json({ message: m });
}

export const POST = guard(handlePOST);
