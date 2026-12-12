import { AgentRequest, type AgentEvent } from "@/lib/agent/protocol";
import { explainFailure } from "@/lib/agent/errors";
import { runCompanion } from "@/lib/agent/run";
import { getUser } from "@/lib/auth/session";
import { DAILY_LIMIT, REQUIRE_LOGIN, agentEnabled, takeTurn } from "@/lib/agent/usage";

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
  if (!agentEnabled()) return Response.json({ error: "夥伴還沒啟用：這個網站沒有設定 Claude 的 API 金鑰。" }, { status: 503 });
  const user = process.env.DATABASE_URL ? await getUser().catch(() => null) : null;
  if (user) {
    if (!(await takeTurn(user.id))) return Response.json({ error: `今天的 ${DAILY_LIMIT} 次用完了，明天再聊。` }, { status: 429 });
  } else {
    if (process.env.DATABASE_URL && REQUIRE_LOGIN) return Response.json({ error: "登入後才能跟夥伴聊。" }, { status: 401 });
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    if (!allow(ip)) return Response.json({ error: "這一小時問得有點多了，休息一下再來。" }, { status: 429 });
  }

  const body = AgentRequest.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });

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
          console.error("[agent]", e instanceof Error ? e.message : e);
          emit({ type: "error", ...explainFailure(e) });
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
