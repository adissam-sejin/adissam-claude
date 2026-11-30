import { guard } from "@/lib/ctx";
import { NextResponse } from "next/server";
import { newId, now, store } from "@/lib/store";
import { Message } from "@/lib/types";

async function handlePOST(req: Request) {
  const { text, mode } = await req.json();
  const t = String(text || "").trim().slice(0, 4000);
  if (!t) return NextResponse.json({ error: "빈 메시지" }, { status: 400 });
  const task = mode === "task";
  const m: Message = {
    id: newId(),
    sender: "ceo",
    text: t,
    kind: task ? "task" : "text",
    role: null,
    post_id: null,
    state: task ? "pending" : null,
    created_at: now(),
  };
  await store().addMessage(m);
  return NextResponse.json({ message: m });
}

export const POST = guard(handlePOST);
