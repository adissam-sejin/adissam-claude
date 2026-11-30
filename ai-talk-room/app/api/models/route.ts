import { guard } from "@/lib/ctx";
import { NextResponse } from "next/server";
import { listModels, routeOf } from "@/lib/llm";
import { listImageModels } from "@/lib/image";
import { PROVIDERS } from "@/lib/providers";
import { ProviderId } from "@/lib/types";

export const dynamic = "force-dynamic";

/** 이 회사에서 쓸 수 있는 모델 목록 (멤버 설정 드롭다운용) */
async function handleGET(req: Request) {
  const p = new URL(req.url).searchParams.get("provider") as ProviderId;
  if (!PROVIDERS[p]) return NextResponse.json({ error: "unknown provider" }, { status: 400 });
  const kind = new URL(req.url).searchParams.get("kind");
  const models = kind === "image" ? await listImageModels() : await listModels(p);
  return NextResponse.json({ route: routeOf(p), models: models.slice(0, 200) });
}

export const GET = guard(handleGET);
