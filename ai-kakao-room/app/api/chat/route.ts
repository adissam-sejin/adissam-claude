import { NextResponse } from "next/server";
import { newId, now, store } from "@/lib/store";
import { Message } from "@/lib/types";

export async function POST(req: Request) {
  const { text } = await req.json();
  const t = String(text || "").trim().slice(0, 4000);
  if (!t) return NextResponse.json({ error: "빈 메시지" }, { status: 400 });
  const m: Message = { id: newId(), sender: "ceo", text: t, kind: "text", post_id: null, state: "pending", created_at: now() };
  await store().addMessage(m);
  return NextResponse.json({ message: m });
}
