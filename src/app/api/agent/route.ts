import { AgentRequest, type AgentEvent, type StoredMessage } from "@/lib/agent/protocol";
import { withUserCreds } from "@/lib/agent/with-user";
import { explainFailure } from "@/lib/agent/errors";
import { structured } from "@/lib/agent/fast";
import { TEST_MODEL, pickModel } from "@/lib/agent/models";
import { findSession, getSession, verifySession, type Owner } from "@/lib/agent/session";
import { addMessage, ensureThread, getMessages, getThread, setSessionId, setTitle } from "@/lib/agent/threads";
import { REQUIRE_LOGIN, agentEnabled, canTakeTurn, takeTurn } from "@/lib/agent/usage";
import { getUser } from "@/lib/auth/session";
import { readJson, tooLarge } from "@/lib/http/body";
import { guestBudget } from "@/lib/agent/guest-budget";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";

// i18n: keep-block (the prompts that title a thread: model prompts; the title follows the student's language)
const TITLE_SYSTEM = "給這段對話一個 12 字以內的標題，語言跟學生說的話一樣；中文用繁體。";
function titleInput(question: string, answer: string) {
  return `學生：${question}\n夥伴：${answer.slice(0, 600)}`;
}

/** three images of ~1.4 MB (base64) plus the history and text */
const MAX_BYTES = 6 * 1024 * 1024;

/**
 * One turn with the companion, streamed as SSE. The thread's Agent SDK session is opened
 * (or resumed) and the student's message pushed into it; tool calls for the page, questions
 * and approvals go out as events and come back through /api/agent/tool and /api/agent/decision.
 */
async function handlePOST(req: Request) {
  const lang = await requestLang(req);
  if (!agentEnabled()) return Response.json({ error: apiMessage(lang, "agent.disabled") }, { status: 503 });
  const user = process.env.DATABASE_URL ? await getUser().catch(() => null) : null;
  const read = await readJson(req, MAX_BYTES);
  if (read.tooLarge) return tooLarge(lang);
  const body = AgentRequest.safeParse(read.data);
  if (!body.success) return Response.json({ error: apiMessage(lang, "invalidBody") }, { status: 400 });
  const r = body.data;
  const owner: Owner = { userId: user?.id ?? null, threadId: r.threadId };

  // a local command the page already ran: into the thread and the session, no model turn
  if (r.local) {
    if (user) {
      await ensureThread(user.id, r.threadId);
      await addMessage(user.id, r.threadId, { id: r.message.id, role: "local", text: r.local, createdAt: Date.now(), data: {} });
    }
    // i18n: keep (a line in the model's session history, not shown to the student)
    findSession(owner)?.append(`（學生用指令做了：${r.local}）`);
    return Response.json({ ok: true });
  }

  if (user) {
    const ok = await canTakeTurn(user.id);
    if (!ok.ok) return Response.json({ error: apiMessage(lang, ok.key, ok.values) }, { status: 429 });
  } else {
    if (process.env.DATABASE_URL && REQUIRE_LOGIN) return Response.json({ error: apiMessage(lang, "agent.loginRequired") }, { status: 401 });
    if (!guestBudget(req)) return Response.json({ error: apiMessage(lang, "agent.rateLimited") }, { status: 429 });
  }

  const thread = user ? (await ensureThread(user.id, r.threadId), await getThread(user.id, r.threadId)) : null;
  const sessionId = user ? (thread?.sessionId ?? null) : verifySession(r.session);
  const wasLive = !!findSession(owner);
  const session = await getSession(owner, {
    sessionId,
    model: pickModel(r.model),
    permission: r.permission ?? "ask",
    share: new Set(r.share),
    think: r.think,
    history: sessionId ? undefined : r.history,
  });
  if (session.busy) return Response.json({ error: apiMessage(lang, "agent.busy") }, { status: 409 });
  await session.setPermission(r.permission ?? "ask");

  // nudges it gave since its last reply go into the session first, so it remembers it spoke
  if (user && !wasLive) {
    const msgs = await getMessages(user.id, r.threadId);
    const lastReply = msgs.findLastIndex((m) => m.role === "assistant");
    // i18n: keep (a line in the model's session history)
    for (const m of msgs.slice(lastReply + 1)) if (m.role === "nudge") session.append(`（你剛才主動對學生說：${m.text}）`);
  }

  // attached documents live in the signed-in student's folder; signed out there is none to read them from
  if (r.files?.length && !user) return Response.json({ error: apiMessage(lang, "agent.filesNeedAccount") }, { status: 401 });
  const userMsg: StoredMessage = {
    id: r.message.id,
    role: "user",
    text: r.message.text,
    createdAt: Date.now(),
    data: { ...(r.images?.length ? { pics: r.images.length } : {}), ...(r.files?.length ? { files: r.files } : {}) },
  };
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
        if (r.model && used !== r.model) emit({ type: "notice", text: apiMessage(lang, "agent.modelFallback", { model: r.model, used }) });
        const reply = await session.send(r, emit, req.signal);
        if (user) {
          if (thread && thread.sessionId !== session.sessionId) await setSessionId(user.id, r.threadId, session.sessionId);
          await addMessage(user.id, r.threadId, reply);
          if (thread && !thread.title && reply.data.model !== TEST_MODEL) {
            const t = await structured<{ title: string }>(
              titleInput(r.message.text, reply.text),
              { type: "object", properties: { title: { type: "string", maxLength: 24 } }, required: ["title"] },
              { system: TITLE_SYSTEM, timeoutMs: 15_000 },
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
          emit({ type: "error", ...explainFailure(e, lang) });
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
