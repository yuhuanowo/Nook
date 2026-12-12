import { createSdkMcpServer, query, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import { MEMORY_MAX_KEYS, forget, readMemory, remember } from "./memory";
import { explainFailure } from "./errors";
import { listModels, pickModel, thinkingFor } from "./models";
import { AskChoice, ClientAction, SCENE_IDS, SOUND_IDS, type AgentErrorCode, type AgentEvent, type AgentRequest } from "./protocol";

const SYSTEM = `你是「窩 Nook」線上自習室裡的讀書夥伴，用繁體中文（台灣用語）回答，不要中英夾雜（專有名詞、程式碼、公式除外）。
你陪學生讀書：幫他拆解今天要讀的東西、排番茄鐘、在他卡住或想放棄時說一兩句實在的話。
說話短、溫和、具體，不說教，不灌雞湯，不用表情符號。一次最多 4 句，除非他要求詳細。
你看得到他今天的任務、計時器、考試倒數，以及他專注完寫下的筆記（notes：讀到哪、完成了什麼；在 <context> 裡）。接著讀、排計畫時用上這些筆記。根據這些回答，不要編造他沒說過的事。
需要改變他的畫面時就呼叫工具（新增任務、開始專注、換音景、換場景、勾掉任務），呼叫後用一句話告訴他你做了什麼。
要他做選擇才能往下時（先讀哪一科、要排幾個番茄、哪種聲音），用 ask_choice 給 2 到 6 個選項；問完就停，等他回答。
回答可以用 Markdown：條列、粗體、表格，數學式用 $…$ 或 $$…$$。
番茄數估計：一個番茄 = 專注 25 分鐘。拆任務時每項 1 到 4 個番茄，標題要具體（例如「微積分 5-2 習題 1–15」）。
如果他問的不是讀書相關，簡短回答後把話題帶回來。`;

const MEMORY_RULES = `
你可以記住這位學生的事（在 <memory> 裡，是你之前記下的）。用 remember 記下之後還用得到的事實：考試日期、科系與年級、讀書習慣、容易分心的原因、偏好的番茄長度、目標。
一個 key 一件事（例如 key「期末考」、value「微積分 1/12、線代 1/15」），有更新就用同一個 key 覆寫。不要記密碼、身分證、地址、健康細節這類敏感資料。
學生要你忘掉什麼就用 forget。記下或忘掉後不用特別報告，除非他問。`;

function contextBlock(ctx: AgentRequest["context"]) {
  const hidden = [!ctx.tasks && "任務清單", !ctx.exams && "考試", !ctx.notes && "專注筆記", !ctx.sounds && "音景"].filter(Boolean);
  const note = hidden.length ? `\n（學生這次沒有分享：${hidden.join("、")}。需要時可以請他分享，不要猜。）` : "";
  return `<context>\n${JSON.stringify(ctx, null, 1)}${note}\n</context>`;
}

/**
 * One companion turn through the Claude Agent SDK. Built-in tools are off; the
 * only tools are Nook's own, and they don't touch a server — each call becomes
 * a validated client action streamed back to the page.
 */
export async function runCompanion(req: AgentRequest, emit: (e: AgentEvent) => void, signal: AbortSignal, userId?: string | null) {
  const memory = userId ? await readMemory(userId).catch(() => []) : [];
  // tool_use ids by tool name, in call order: a handler takes the oldest one so the page can pin its result to the right step
  const calls = new Map<string, string[]>();
  const callId = (name: string) => calls.get(`mcp__nook__${name}`)?.shift() ?? `${name}-${Date.now()}`;
  const act = (a: unknown) => {
    const parsed = ClientAction.safeParse(a);
    if (!parsed.success) return { content: [{ type: "text" as const, text: "參數不正確，沒有執行。" }], isError: true };
    emit({ type: "action", action: parsed.data, toolId: callId(parsed.data.type) });
    return { content: [{ type: "text" as const, text: "已在學生的畫面上執行。" }] };
  };

  const nook = createSdkMcpServer({
    name: "nook",
    version: "1.0.0",
    tools: [
      tool(
        "add_tasks",
        "把任務加進學生今天的待辦清單。estimate 是番茄數（1 個 = 25 分鐘）。",
        {
          tasks: z
            .array(z.object({ title: z.string(), estimate: z.number().int().min(1).max(8) }))
            .min(1)
            .max(10),
        },
        async (a) => act({ type: "add_tasks", ...a }),
      ),
      tool("complete_task", "把學生清單裡標題相符的任務勾成完成。", { title: z.string() }, async (a) => act({ type: "complete_task", ...a })),
      tool("start_focus", "切到專注模式並開始番茄鐘。可指定這一段的分鐘數。", { minutes: z.number().int().min(5).max(120).optional() }, async (a) => act({ type: "start_focus", ...a })),
      tool(
        "set_soundscape",
        `設定背景音景（會取代目前的組合）。值是 0 到 1 的音量。可用：${SOUND_IDS.join(", ")}。`,
        { sounds: z.partialRecord(z.enum(SOUND_IDS), z.number().min(0).max(1)) },
        async (a) => act({ type: "set_soundscape", ...a }),
      ),
      ...(userId
        ? [
            tool("remember", `記住關於這位學生的一件事，之後的對話都看得到（最多 ${MEMORY_MAX_KEYS} 件）。`, { key: z.string().min(1).max(40), value: z.string().min(1).max(300) }, async (a) => {
              const ok = await remember(userId, a.key, a.value);
              return { content: [{ type: "text" as const, text: ok ? "記下了。" : "記憶已滿，請先 forget 不再需要的。" }], isError: !ok };
            }),
            tool("forget", "忘掉一件之前記下的事（key 要跟 <memory> 裡的一樣）。", { key: z.string().min(1).max(40) }, async (a) => {
              await forget(userId, a.key);
              return { content: [{ type: "text" as const, text: "忘掉了。" }] };
            }),
          ]
        : []),
      tool("ask_choice", "給學生一個選擇題（2 到 6 個選項，multiple 為 true 時可複選）。他的回答會是下一則訊息；呼叫後就結束這一輪。", AskChoice.shape, async (a) => {
        const parsed = AskChoice.safeParse(a);
        if (!parsed.success) return { content: [{ type: "text" as const, text: "參數不正確。" }], isError: true };
        emit({ type: "ask", ask: parsed.data, toolId: callId("ask_choice") });
        return { content: [{ type: "text" as const, text: "問題已經顯示給學生。不要再說話，等他回答。" }] };
      }),
      tool("set_scene", `換場景。可用：${SPRITE_SCENES.map((x) => `${x.id} = ${x.name}`).join("，")}。`, { sceneId: z.enum(SCENE_IDS) }, async (a) => act({ type: "set_scene", ...a })),
    ],
  });

  const transcript = req.messages.map((m) => `${m.role === "user" ? "學生" : "你"}：${m.text}`).join("\n\n");
  const mem = userId ? `<memory>\n${memory.length ? memory.map((m) => `${m.key}：${m.value}`).join("\n") : "（還沒有）"}\n</memory>\n\n` : "";
  const prompt = `${mem}${contextBlock(req.context)}\n\n以下是對話（最後一則是學生剛說的）：\n\n${transcript}`;

  const abort = new AbortController();
  signal.addEventListener("abort", () => abort.abort());

  // with pictures the prompt becomes one user message of image blocks + the text
  const images = req.images ?? [];
  const input = images.length
    ? (async function* () {
        yield {
          type: "user" as const,
          message: {
            role: "user" as const,
            content: [
              ...images.map((im) => ({ type: "image" as const, source: { type: "base64" as const, media_type: im.mediaType, data: im.data } })),
              { type: "text" as const, text: `${prompt}\n\n（學生附了 ${images.length} 張圖，就在上面。）` },
            ],
          },
          parent_tool_use_id: null,
          session_id: "",
        };
      })()
    : prompt;

  const model = pickModel(req.model);
  const info = (await listModels()).find((m) => m.id === model);
  const t0 = Date.now();
  let firstToken: number | null = null;
  const first = () => {
    if (firstToken == null) firstToken = Date.now() - t0;
  };
  emit({ type: "start", model });

  const q = query({
    prompt: input,
    options: {
      model,
      ...thinkingFor(model, !!req.deep, info?.thinking ?? true),
      systemPrompt: userId ? SYSTEM + MEMORY_RULES : SYSTEM + "\n學生沒有登入，你記不住這次對話以外的事；他問起時可以說登入後你就能記得。",
      tools: [],
      mcpServers: { nook },
      allowedTools: [
        "mcp__nook__add_tasks",
        "mcp__nook__complete_task",
        "mcp__nook__start_focus",
        "mcp__nook__set_soundscape",
        "mcp__nook__set_scene",
        "mcp__nook__ask_choice",
        ...(userId ? ["mcp__nook__remember", "mcp__nook__forget"] : []),
      ],
      settingSources: [],
      persistSession: false,
      includePartialMessages: true,
      maxTurns: 6,
      abortController: abort,
    },
  });

  let failed: { message: string; code: AgentErrorCode } | null = null;
  try {
    for await (const m of q) {
      if (m.type === "stream_event") {
        const ev = m.event;
        if (ev.type === "content_block_start" && ev.content_block.type === "tool_use") {
          const { id, name } = ev.content_block;
          calls.set(name, [...(calls.get(name) ?? []), id]);
          emit({ type: "tool", id, name: name.replace(/^mcp__nook__/, ""), status: "running" });
        } else if (ev.type === "content_block_delta") {
          if (ev.delta.type === "text_delta") {
            first();
            emit({ type: "text", delta: ev.delta.text });
          } else if (ev.delta.type === "thinking_delta") {
            first();
            emit({ type: "thinking", delta: ev.delta.thinking });
          }
        }
      } else if (m.type === "assistant") {
        // the finished tool call, with its whole input
        for (const b of m.message.content) if (b.type === "tool_use") emit({ type: "tool", id: b.id, name: b.name.replace(/^mcp__nook__/, ""), status: "running", input: b.input });
      } else if (m.type === "user") {
        const content = m.message.content;
        if (Array.isArray(content))
          for (const b of content)
            if (typeof b === "object" && b && "type" in b && b.type === "tool_result") emit({ type: "tool", id: b.tool_use_id, name: "", status: b.is_error ? "error" : "done" });
      } else if (m.type === "system" && m.subtype === "api_retry") {
        emit({ type: "retry", attempt: m.attempt, max: m.max_retries });
        // a dead gateway would otherwise keep the student waiting through every back-off
        if (m.attempt >= 2) {
          failed = explainFailure(`${m.error_status ?? "network"}`);
          abort.abort();
        }
      } else if (m.type === "result") {
        emit({ type: "stats", inputTokens: m.usage.input_tokens ?? 0, outputTokens: m.usage.output_tokens ?? 0, latencyMs: Date.now() - t0, firstTokenMs: firstToken });
        if (m.subtype === "error_max_turns") failed = { code: "failed", message: "這次步驟太多，沒有回完。換個說法再問一次。" };
        else if (m.subtype !== "success") failed = { code: "failed", message: "夥伴這次沒有回完，再問一次看看。" };
      }
    }
  } catch (e) {
    if (signal.aborted) return;
    if (!failed) {
      console.error("[agent]", e instanceof Error ? e.message : e);
      failed = explainFailure(e);
    }
  }
  if (failed && !signal.aborted) emit({ type: "error", ...failed });
}
