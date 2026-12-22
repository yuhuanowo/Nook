import { anthropicHeaders, gatewayFetch } from "@/lib/agent/creds";
import { recordUsage } from "@/lib/agent/usage";
import { gatewayBase, roleModel } from "@/lib/agent/roles";

/*
 * Reading a page image (a scan, a photo of notes) with the vision model. The answer comes back
 * as structured output — a forced tool call — so it always has the page text in Markdown and how
 * sure the model was, never a chatty preamble.
 */

export interface OcrResult {
  markdown: string;
  /** 0–1: the model's own estimate, lowered when it marks unreadable parts */
  confidence: number;
  /** "printed" | "handwritten" | "mixed" | "blank" */
  kind: string;
}

const PROMPT = `這是一頁學習資料的圖（可能是講義掃描、投影片照片或手寫筆記）。把整頁的內容一字不漏地轉成 Markdown：
- 保留版面結構：標題用 #、##，條列用 -，編號照原樣
- 數學與化學式用 LaTeX：行內 $...$，獨立一行的用 $$...$$
- 表格用 Markdown 表格
- 看不清楚的字寫成 [?]，不要猜，也不要補原文沒有的內容
- 用原文的語言和字形：原文是繁體中文就逐字用繁體，不要寫成簡體字（例如「數」不是「数」、「點」不是「点」）
- 只轉寫，不解釋、不摘要
最後用 page 工具回傳。`;

const TOOL = {
  name: "page",
  description: "Return the transcribed page.",
  input_schema: {
    type: "object",
    properties: {
      markdown: { type: "string", description: "The whole page as Markdown (LaTeX for formulas, tables as Markdown tables)." },
      confidence: { type: "number", minimum: 0, maximum: 1, description: "How sure you are the transcription is faithful (1 = every character certain)." },
      kind: { type: "string", enum: ["printed", "handwritten", "mixed", "blank"] },
    },
    required: ["markdown", "confidence", "kind"],
  },
};

/** One page image → Markdown. Throws when there is no vision model or the call fails. */
export async function ocrPage(image: { data: Buffer; mime: string }, opts: { model?: string; signal?: AbortSignal } = {}): Promise<OcrResult> {
  const model = opts.model ?? (await roleModel("vision"));
  if (!model) throw new Error("no-vision-model");
  const body = {
    model,
    max_tokens: 8000,
    tools: [TOOL],
    tool_choice: { type: "tool", name: "page" },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: image.mime, data: image.data.toString("base64") } },
          { type: "text", text: PROMPT },
        ],
      },
    ],
  };
  const r = await gatewayFetch(`${gatewayBase()}/v1/messages`, {
    method: "POST",
    headers: { ...anthropicHeaders(), "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: opts.signal ?? AbortSignal.timeout(120_000),
  });
  if (!r.ok) throw new Error(`vision ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = (await r.json()) as { content?: { type: string; name?: string; input?: Partial<OcrResult>; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
  await recordUsage({ kind: "ocr", model, inputTokens: j.usage?.input_tokens, outputTokens: j.usage?.output_tokens, costUsd: null });
  const call = j.content?.find((c) => c.type === "tool_use" && c.name === "page")?.input;
  // a model that ignored the tool still answered: keep its text, but say we're less sure
  const markdown = (
    call?.markdown ??
    j.content
      ?.filter((c) => c.type === "text")
      .map((c) => c.text)
      .join("\n") ??
    ""
  ).trim();
  const unsure = (markdown.match(/\[\?\]/g) ?? []).length;
  const stated = typeof call?.confidence === "number" ? Math.max(0, Math.min(1, call.confidence)) : 0.6;
  return { markdown, confidence: Math.max(0, Math.round((stated - Math.min(0.4, unsure * 0.03)) * 100) / 100), kind: call?.kind ?? "printed" };
}
