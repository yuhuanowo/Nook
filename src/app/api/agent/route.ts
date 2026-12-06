import { AgentRequest, type AgentEvent } from "@/lib/agent/protocol";
import { runCompanion } from "@/lib/agent/run";
import { getUser } from "@/lib/auth/session";

/** Free product, real API bill: a small per-IP budget. */
const WINDOW_MS = 60 * 60_000;
const LIMIT = Number(process.env.NOOK_AGENT_HOURLY_LIMIT || 30);
const g = globalThis as { __nookAgentHits?: Map<string, number[]> };
const hits: Map<string, number[]> = (g.__nookAgentHits ??= new Map());

function allow(ip: string) {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= LIMIT) return false;
  list.push(now);
  hits.set(ip, list);
  return true;
}

export async function POST(req: Request) {
  // production needs an API key; local dev may use the developer's Claude Code login
  if (process.env.NODE_ENV === "production" && !process.env.ANTHROPIC_API_KEY)
    return Response.json({ error: "夥伴還沒啟用（伺服器沒有設定 API 金鑰）。" }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allow(ip)) return Response.json({ error: "這一小時問得有點多了，休息一下再來。" }, { status: 429 });

  const body = AgentRequest.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });

  const user = process.env.DATABASE_URL ? await getUser().catch(() => null) : null;
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: AgentEvent) => {
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {}
      };
      try {
        await runCompanion(body.data, emit, req.signal, user?.id);
      } catch (e) {
        if (!req.signal.aborted) {
          console.error("[agent]", e);
          emit({ type: "error", message: "夥伴暫時連不上，等一下再試。" });
        }
      }
      emit({ type: "done" });
      try {
        controller.close();
      } catch {}
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" },
  });
}
