import { discover, fastModelId, sizeEnv } from "./models";
import { anthropicHeaders, creds, gatewayFetch } from "./creds";
import { knownCost, recordUsage } from "./usage";

/*
 * One-shot calls to the fast model (nudges, distillation, thread titles): a plain
 * Messages API request through the same gateway, no agent loop, JSON out.
 */

export const fastModel = () => fastModelId();

async function fastText(system: string, user: string, { maxTokens = 600, timeoutMs = 25_000 } = {}): Promise<string> {
  const r = await gatewayFetch(`${creds().base}/v1/messages`, {
    method: "POST",
    headers: { ...anthropicHeaders(), "content-type": "application/json" },
    body: JSON.stringify({ model: fastModel(), max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!r.ok) throw new Error(`fast model ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
  const j = (await r.json()) as { content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
  await recordUsage({ kind: "fast", model: fastModel(), inputTokens: j.usage?.input_tokens, outputTokens: j.usage?.output_tokens, costUsd: null });
  return (j.content ?? [])
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("");
}

/**
 * The first JSON object in a model's reply: it may be fenced in ```json, wrapped in prose,
 * or (small models) followed by more text. Returns null when there is none that parses.
 */
export function parseJsonLoose<T = unknown>(text: string): T | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const src = fenced ? fenced[1] : text;
  const start = src.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) {
      try {
        return JSON.parse(src.slice(start, i + 1)) as T;
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function fastJson<T>(system: string, user: string, opts?: { maxTokens?: number; timeoutMs?: number }): Promise<T | null> {
  return parseJsonLoose<T>(await fastText(system, user, opts));
}

/**
 * A one-shot SDK query with structured output (json_schema) on the fast model: nudges,
 * distillation, titles. Falls back to reading JSON out of the text when the model
 * answered in prose instead.
 */
export async function structured<T>(
  prompt: string,
  schema: Record<string, unknown>,
  opts: { system: string; model?: string; timeoutMs?: number; kind?: "fast" | "nudge" },
): Promise<{ value: T | null; costUsd: number }> {
  const [{ query }, { agentDirs, agentEnv }] = await Promise.all([import("@anthropic-ai/claude-agent-sdk"), import("./env"), discover()]);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), opts.timeoutMs ?? 40_000);
  let value: T | null = null;
  let costUsd = 0;
  try {
    const q = query({
      prompt,
      options: {
        model: opts.model ?? fastModel(),
        systemPrompt: opts.system,
        outputFormat: { type: "json_schema", schema },
        tools: [],
        settingSources: [],
        persistSession: false,
        maxTurns: 3,
        cwd: agentDirs().cwd,
        env: { ...agentEnv(), ...sizeEnv(opts.model ?? fastModel()) },
        abortController: abort,
      },
    });
    for await (const m of q) {
      if (m.type !== "result") continue;
      costUsd = Object.entries(m.modelUsage ?? {}).reduce((n, [id, v]) => n + (knownCost(id, v.costUSD) ?? 0), 0);
      for (const [model, v] of Object.entries(m.modelUsage ?? {}))
        await recordUsage({
          kind: opts.kind ?? "fast",
          model,
          inputTokens: (v.inputTokens ?? 0) + (v.cacheReadInputTokens ?? 0) + (v.cacheCreationInputTokens ?? 0),
          outputTokens: v.outputTokens ?? 0,
          costUsd: v.costUSD ?? null,
        });
      if (m.subtype === "success") value = (m.structured_output as T | undefined) ?? parseJsonLoose<T>(m.result);
    }
  } finally {
    clearTimeout(timer);
  }
  return { value, costUsd };
}
