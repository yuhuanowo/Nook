/**
 * Drive the companion's SDK session from the command line against the real gateway, playing
 * the page: answers tool calls, questions and approvals. One check per shipped feature.
 *   pnpm exec tsx --env-file=.env.local scripts/dev/companion-smoke.mts [model]
 */
import { decide, deliver } from "../../src/lib/agent/bridge";
import type { AgentEvent, AgentRequest } from "../../src/lib/agent/protocol";
import { getSession, type LiveSession } from "../../src/lib/agent/session";

const model = process.argv[2] || process.env.NOOK_AGENT_MODEL || "qwen4-35b-a3b";
const owner = { userId: null, threadId: `smoke-${Date.now()}` };
const results: Record<string, string> = {};

function req(text: string): AgentRequest {
  return {
    threadId: owner.threadId,
    message: { id: crypto.randomUUID(), text },
    now: { now: "2026/12/12 21:30（週六）", tz: 480, page: "home", scene: "雨夜窗邊", timer: { phase: "focus", status: "idle", remainingMin: 25 } },
    share: ["tasks", "exams", "sessions", "room"],
    model,
    permission: "ask",
  };
}

async function turn(s: LiveSession, text: string, label: string) {
  const seen: AgentEvent[] = [];
  let run: { runId: string; token: string } | null = null;
  const emit = (e: AgentEvent) => {
    seen.push(e);
    if (e.type === "start") run = { runId: e.runId, token: e.token };
    if (e.type === "tool_call" && run) {
      const r = run;
      setTimeout(() => {
        const result =
          e.name === "add_tasks"
            ? {
                ok: true,
                result: { added: (e.input as { tasks: { title: string }[] }).tasks.map((t, i) => ({ id: `t${i}`, title: t.title })) },
                summary: `加了 ${(e.input as { tasks: unknown[] }).tasks.length} 項任務`,
                undo: { kind: "delete_tasks", ids: ["t0"] },
              }
            : e.name === "get_today"
              ? { ok: true, result: { tasks: [{ id: "x1", title: "微積分 5-2 習題", done: false, estimate: 2 }], focusMinutes: 50, streak: 3 }, summary: "看了今天" }
              : { ok: true, result: { ok: true }, summary: e.name };
        deliver(r.runId, r.token, e.id, result as never);
      }, 50);
    }
    if (e.type === "ask" && run) {
      const r = run;
      const q = e.questions[0];
      setTimeout(() => decide(r.runId, r.token, e.id, { kind: "answer", answers: { [q.question]: q.options[1]?.label ?? q.options[0].label } }), 50);
    }
    if (e.type === "approval" && run) {
      const r = run;
      setTimeout(() => decide(r.runId, r.token, e.approval.id, { kind: "approve", scope: "once" }), 50);
    }
  };
  const t0 = Date.now();
  const reply = await s.send(req(text), emit, new AbortController().signal);
  const kinds = [...new Set(seen.map((e) => e.type))].join(",");
  const steps = (reply.data.steps ?? []).map((x) => `${x.kind ?? "tool"}:${x.name}${x.parent ? "(nested)" : ""}=${x.status}`).join(" ");
  console.log(
    `\n[${label}] ${((Date.now() - t0) / 1000).toFixed(1)}s state=${reply.data.state} events=${kinds}\n  steps: ${steps}\n  text: ${reply.text.slice(0, 160).replace(/\n/g, " ")}${reply.data.error ? `\n  error: ${reply.data.error}` : ""}`,
  );
  return { reply, seen };
}

const s = await getSession(owner, { sessionId: null, model, permission: "ask", share: new Set(["tasks", "exams", "sessions", "room"]) });
const a = await turn(s, "我叫小魚，期中考是微積分。幫我加兩個任務：微積分 5-2 習題、英文單字 Unit 7。", "page tool");
results["MCP page tool + real result"] = a.reply.data.steps?.some((x) => x.name === "add_tasks" && x.status === "done" && x.undo) ? "pass" : "FAIL";
const b = await turn(s, "用 AskUserQuestion 問我今晚先讀微積分還是英文，然後照我選的說一句。", "AskUserQuestion");
results["AskUserQuestion via canUseTool"] = b.seen.some((e) => e.type === "ask") && b.reply.data.ask?.answers ? "pass" : "FAIL";
const c = await turn(s, "請家教（tutor）用一句話解釋什麼是導數。", "subagent");
console.log("  tutor answer in this turn:", /導數|變化率|斜率/.test(c.reply.text));
results["subagent (tutor), answer in the same turn"] = c.reply.data.steps?.some((x) => x.kind === "subagent" && x.status === "done") && /導數|變化率|斜率/.test(c.reply.text) ? "pass" : "FAIL";
const d = await turn(s, "/nook:plan", "skill");
results["skill /nook:plan"] = d.reply.data.steps?.some((x) => x.kind === "skill") ? "pass" : "FAIL";
const e = await turn(s, "明天考微積分 5-1 到 5-2 的小考。用任務清單工具（TaskCreate）列出三件準備的事，再用 TaskUpdate 把第一件標成進行中。不用問我，直接列。", "task list");
results["task list (TaskCreate/Update)"] = (e.reply.data.todos?.length ?? 0) >= 2 ? "pass" : "FAIL";
const f = await turn(s, "一次幫我加 6 個任務：讀 1-1、1-2、1-3、1-4、1-5、1-6，各 1 個番茄。", "approval");
results["approval (canUseTool → ask the student)"] = f.seen.some((x) => x.type === "approval") ? "pass" : "FAIL";
const sid = s.sessionId;
s.close();
const s2 = await getSession(owner, { sessionId: sid, model, permission: "ask", share: new Set(["tasks"]) });
const g = await turn(s2, "我叫什麼名字？期中考考什麼？", "resume");
results["resume from the session store"] = /小魚/.test(g.reply.text) && /微積分/.test(g.reply.text) ? "pass" : "FAIL";
s2.close();
console.log(`\n=== ${model} ===`);
for (const [k, v] of Object.entries(results)) console.log(`${v === "pass" ? "✓" : "✗"} ${k}`);
process.exit(0);
