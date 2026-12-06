import { createSdkMcpServer, query, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import { MEMORY_MAX_KEYS, forget, readMemory, remember } from "./memory";
import { ClientAction, SCENE_IDS, SOUND_IDS, type AgentEvent, type AgentRequest } from "./protocol";

const MODEL = process.env.NOOK_AGENT_MODEL || "claude-opus-5-5";

const SYSTEM = `你是「窩 Nook」線上自習室裡的讀書夥伴，用繁體中文（台灣用語）回答。
你陪學生讀書：幫他拆解今天要讀的東西、排番茄鐘、在他卡住或想放棄時說一兩句實在的話。
說話短、溫和、具體，不說教，不灌雞湯，不用表情符號。一次最多 4 句，除非他要求詳細。
你看得到他今天的任務、計時器、考試倒數，以及他專注完寫下的筆記（notes：讀到哪、完成了什麼；在 <context> 裡）。接著讀、排計畫時用上這些筆記。根據這些回答，不要編造他沒說過的事。
需要改變他的畫面時就呼叫工具（新增任務、開始專注、換音景、換場景、勾掉任務），呼叫後用一句話告訴他你做了什麼。
番茄數估計：一個番茄 = 專注 25 分鐘。拆任務時每項 1 到 4 個番茄，標題要具體（例如「微積分 5-2 習題 1–15」）。
如果他問的不是讀書相關，簡短回答後把話題帶回來。`;

const MEMORY_RULES = `
你可以記住這位學生的事（在 <memory> 裡，是你之前記下的）。用 remember 記下之後還用得到的事實：考試日期、科系與年級、讀書習慣、容易分心的原因、偏好的番茄長度、目標。
一個 key 一件事（例如 key「期末考」、value「微積分 1/12、線代 1/15」），有更新就用同一個 key 覆寫。不要記密碼、身分證、地址、健康細節這類敏感資料。
學生要你忘掉什麼就用 forget。記下或忘掉後不用特別報告，除非他問。`;

function contextBlock(ctx: AgentRequest["context"]) {
  return `<context>\n${JSON.stringify(ctx, null, 1)}\n</context>`;
}

/**
 * One companion turn through the Claude Agent SDK. Built-in tools are off; the
 * only tools are Nook's own, and they don't touch a server — each call becomes
 * a validated client action streamed back to the page.
 */
export async function runCompanion(req: AgentRequest, emit: (e: AgentEvent) => void, signal: AbortSignal, userId?: string | null) {
  const memory = userId ? await readMemory(userId).catch(() => []) : [];
  const act = (a: unknown) => {
    const parsed = ClientAction.safeParse(a);
    if (!parsed.success) return { content: [{ type: "text" as const, text: "參數不正確，沒有執行。" }], isError: true };
    emit({ type: "action", action: parsed.data });
    return { content: [{ type: "text" as const, text: "已在學生的畫面上執行。" }] };
  };

  const nook = createSdkMcpServer({
    name: "nook",
    version: "1.0.0",
    tools: [
      tool(
        "add_tasks",
        "把任務加進學生今天的待辦清單。estimate 是番茄數（1 個 = 25 分鐘）。",
        { tasks: z.array(z.object({ title: z.string(), estimate: z.number().int().min(1).max(8) })).min(1).max(10) },
        async (a) => act({ type: "add_tasks", ...a }),
      ),
      tool("complete_task", "把學生清單裡標題相符的任務勾成完成。", { title: z.string() }, async (a) => act({ type: "complete_task", ...a })),
      tool(
        "start_focus",
        "切到專注模式並開始番茄鐘。可指定這一段的分鐘數。",
        { minutes: z.number().int().min(5).max(120).optional() },
        async (a) => act({ type: "start_focus", ...a }),
      ),
      tool(
        "set_soundscape",
        `設定背景音景（會取代目前的組合）。值是 0 到 1 的音量。可用：${SOUND_IDS.join(", ")}。`,
        { sounds: z.partialRecord(z.enum(SOUND_IDS), z.number().min(0).max(1)) },
        async (a) => act({ type: "set_soundscape", ...a }),
      ),
      ...(userId
        ? [
            tool(
              "remember",
              `記住關於這位學生的一件事，之後的對話都看得到（最多 ${MEMORY_MAX_KEYS} 件）。`,
              { key: z.string().min(1).max(40), value: z.string().min(1).max(300) },
              async (a) => {
                const ok = await remember(userId, a.key, a.value);
                return { content: [{ type: "text" as const, text: ok ? "記下了。" : "記憶已滿，請先 forget 不再需要的。" }], isError: !ok };
              },
            ),
            tool("forget", "忘掉一件之前記下的事（key 要跟 <memory> 裡的一樣）。", { key: z.string().min(1).max(40) }, async (a) => {
              await forget(userId, a.key);
              return { content: [{ type: "text" as const, text: "忘掉了。" }] };
            }),
          ]
        : []),
      tool("set_scene", `換場景。可用：${SPRITE_SCENES.map((x) => `${x.id} = ${x.name}`).join("，")}。`, { sceneId: z.enum(SCENE_IDS) }, async (a) =>
        act({ type: "set_scene", ...a }),
      ),
    ],
  });

  const transcript = req.messages.map((m) => `${m.role === "user" ? "學生" : "你"}：${m.text}`).join("\n\n");
  const mem = userId
    ? `<memory>\n${memory.length ? memory.map((m) => `${m.key}：${m.value}`).join("\n") : "（還沒有）"}\n</memory>\n\n`
    : "";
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

  const q = query({
    prompt: input,
    options: {
      model: MODEL,
      systemPrompt: userId ? SYSTEM + MEMORY_RULES : SYSTEM + "\n學生沒有登入，你記不住這次對話以外的事；他問起時可以說登入後你就能記得。",
      tools: [],
      mcpServers: { nook },
      allowedTools: [
        "mcp__nook__add_tasks",
        "mcp__nook__complete_task",
        "mcp__nook__start_focus",
        "mcp__nook__set_soundscape",
        "mcp__nook__set_scene",
        ...(userId ? ["mcp__nook__remember", "mcp__nook__forget"] : []),
      ],
      settingSources: [],
      persistSession: false,
      includePartialMessages: true,
      maxTurns: 6,
      abortController: abort,
    },
  });

  for await (const m of q) {
    if (m.type === "stream_event") {
      const ev = m.event;
      if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") emit({ type: "text", delta: ev.delta.text });
    } else if (m.type === "result") {
      if (m.subtype !== "success") emit({ type: "error", message: "夥伴這次沒有回完，再問一次看看。" });
    }
  }
}
