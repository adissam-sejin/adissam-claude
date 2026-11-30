import { guard } from "@/lib/ctx";
import { runStep, EngineEvent } from "@/lib/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** 에이전트 한 턴을 실행하며 NDJSON 으로 실시간 이벤트를 흘려보낸다 */
async function handlePOST() {
  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const emit = (e: EngineEvent) => {
        try {
          controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
        } catch {}
      };
      try {
        await runStep(emit);
      } catch (e) {
        emit({ type: "error", error: e instanceof Error ? e.message : String(e) });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}

export const POST = guard(handlePOST);
