import { AgentRequest, type AgentEvent, type StoredMessage } from "@/lib/agent/protocol";
import { withUserCreds } from "@/lib/agent/with-user";
import { explainFailure } from "@/lib/agent/errors";
import { structured } from "@/lib/agent/fast";
import { TEST_MODEL, pickModel } from "@/lib/agent/models";
import { findSession, getSession, verifySession, type Owner } from "@/lib/agent/session";
import { addMessage, ensureThread, getMessages, getThread, setSessionId, setTitle } from "@/lib/agent/threads";
import { REQUIRE_LOGIN, agentEnabled, canTakeTurn, takeTurn } from "@/lib/agent/usage";
import { getUser } from "@/lib/auth/session";

/** Signed out (when allowed): a small per-IP budget. */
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

/**
 * One turn with the companion, streamed as SSE. The thread's Agent SDK session is opened
 * (or resumed) and the student's message pushed into it; tool calls for the page, questions
 * and approvals go out as events and come back through /api/agent/tool and /api/agent/decision.
 */
async function handlePOST(req: Request) {
  if (!agentEnabled()) return Response.json({ error: "夥伴還沒啟用：這個網站沒有設定 Claude 的 API 金鑰。" }, { status: 503 });
  const user = process.env.DATABASE_URL ? await getUser().catch(() => null) : null;
  const body = AgentRequest.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const r = body.data;
  const owner: Owner = { userId: user?.id ?? null, threadId: r.threadId };

  // a local command the page already ran: into the thread and the session, no model turn
  if (r.local) {
    if (user) {
      await ensureThread(user.id, r.threadId);
      await addMessage(user.id, r.threadId, { id: r.message.id, role: "local", text: r.local, createdAt: Date.now(), data: {} });
    }
    findSession(owner)?.append(`（學生用指令做了：${r.local}）`);
    return Response.json({ ok: true });
  }

  if (user) {
    const ok = await canTakeTurn(user.id);
    if (!ok.ok) return Response.json({ error: ok.why }, { status: 429 });
  } else {
    if (process.env.DATABASE_URL && REQUIRE_LOGIN) return Response.json({ error: "登入後才能跟夥伴聊。" }, { status: 401 });
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    if (!allow(ip)) return Response.json({ error: "這一小時問得有點多了，休息一下再來。" }, { status: 429 });
  }

  const thread = user ? (await ensureThread(user.id, r.threadId), await getThread(user.id, r.threadId)) : null;
  const sessionId = user ? (thread?.sessionId ?? null) : verifySession(r.session);
  const wasLive = !!findSession(owner);
  const session = await getSession(owner, { sessionId, model: pickModel(r.model), permission: r.permission ?? "ask", share: new Set(r.share), history: sessionId ? undefined : r.history });
  if (session.busy) return Response.json({ error: "夥伴還在回上一則，等它說完或按停止。" }, { status: 409 });
  await session.setPermission(r.permission ?? "ask");

  // nudges it gave since its last reply go into the session first, so it remembers it spoke
  if (user && !wasLive) {
    const msgs = await getMessages(user.id, r.threadId);
    const lastReply = msgs.findLastIndex((m) => m.role === "assistant");
    for (const m of msgs.slice(lastReply + 1)) if (m.role === "nudge") session.append(`（你剛才主動對學生說：${m.text}）`);
  }

  const userMsg: StoredMessage = { id: r.message.id, role: "user", text: r.message.text, createdAt: Date.now(), data: r.images?.length ? { pics: r.images.length } : {} };
  if (user) {
    await addMessage(user.id, r.threadId, userMsg);
    await takeTurn(user.id);
  }

  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: AgentEvent) => {
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {}
      };
      try {
        // the model they picked isn't offered any more (an admin closed it, their key changed): say so, don't switch quietly
        const used = pickModel(r.model);
        if (r.model && used !== r.model) emit({ type: "notice", text: `你選的 ${r.model} 現在沒有提供，這次改用 ${used} 回答。` });
        const reply = await session.send(r, emit, req.signal);
        if (user) {
          if (thread && thread.sessionId !== session.sessionId) await setSessionId(user.id, r.threadId, session.sessionId);
          await addMessage(user.id, r.threadId, reply);
          if (thread && !thread.title && reply.data.model !== TEST_MODEL) {
            const t = await structured<{ title: string }>(
              `學生：${r.message.text}\n夥伴：${reply.text.slice(0, 600)}`,
              { type: "object", properties: { title: { type: "string", maxLength: 24 } }, required: ["title"] },
              { system: "給這段對話一個 12 字以內的標題，語言跟學生說的話一樣；中文用繁體。", timeoutMs: 15_000 },
            ).catch(() => ({ value: null }));
            const title = t.value?.title?.replace(/["「」『』\n]/g, "").trim();
            if (title) {
              await setTitle(user.id, r.threadId, title);
              emit({ type: "title", threadId: r.threadId, title });
            }
          }
        }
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
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
}

export const POST = withUserCreds(handlePOST);
