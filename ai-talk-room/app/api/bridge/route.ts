import { NextResponse } from "next/server";
import { syncBridges } from "@/lib/bridge";

/** 공유 게시판 지금 동기화 */
export async function POST() {
  const r = await syncBridges(true);
  return NextResponse.json(r, { status: r.error ? 502 : 200 });
}
