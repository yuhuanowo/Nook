import { anthropicHeaders, creds, gatewayFetch } from "./creds";
import type { AgentModel } from "./protocol";
import { DEFAULT_THINK, type ThinkLevel } from "./think";
import { site } from "./site";

/*
 * Which models the companion may use: discovered from the gateway's GET /v1/models
 * (cached for an hour, per gateway + key: Nook's, or a student's own key), so nobody has to
 * type a list. On Nook's key an admin's settings (site.ts) choose the open models, the default
 * and the fast model; the env vars below are their first defaults. On a student's own key
 * every chat model they have is offered.
 *   NOOK_AGENT_MODEL       the default (always offered)
 *   NOOK_AGENT_MODELS      optional filter: "claude-*,gemini-*" offers only those;
 *                          "-gpt-*" hides those; mix both. Unset = every chat model.
 *   NOOK_AGENT_FAST_MODEL  the fast model; unset = picked from the discovered list
 * Embedding, image-generation and speech models are never offered. Without a list
 * (no endpoint, no network) only the default and the filter's plain names are offered.
 */

/** On Nook's key: the admin's default. On a student's own key: Nook's default if they have it, else a sensible one of theirs. */
export function defaultModel(): string {
  const nook = site().defaultModel;
  if (creds().source === "nook") return nook;
  const list = cached();
  if (!list?.length) return nook;
  if (list.some((m) => m.id === nook)) return nook;
  for (const re of [/sonnet/i, /opus/i, /gpt-?\d/i, /gemini.*flash$/i, /qwen/i]) {
    const hit = list.find((m) => re.test(m.id) && !m.id.includes("/"));
    if (hit) return hit.id;
  }
  return list[0].id;
}

/**
 * Development only: the end-to-end tests drive the real agent loop against a scripted model
 * server (NOOK_AGENT_TEST_BASE_URL). A turn asking for this model id talks to that server.
 */
export const TEST_MODEL = "nook-scripted";
export const testModelOn = () => (process.env.NODE_ENV !== "production" || process.env.NOOK_E2E === "1") && !!process.env.NOOK_AGENT_TEST_BASE_URL;

export interface Discovered {
  id: string;
  label: string;
  thinking: boolean;
  images: boolean;
  structured: boolean;
  /** the most tokens it writes in one answer, when the gateway says */
  maxOutput?: number;
  /** the most tokens it reads (its context) */
  maxInput?: number;
}

/** Not for conversation: embeddings, image generation, speech, rerankers. */
const NOT_CHAT = /embed|(^|[-/])image(-|$)|imagen|dall-?e|(^|[-/])tts|whisper|transcri|speech|audio|rerank|moderation/i;
export const isChatModel = (m: Pick<Discovered, "id" | "label">) => !NOT_CHAT.test(m.id) && !NOT_CHAT.test(m.label);

/** Where a model comes from, for grouping: the id's prefix, else its family. */
export function providerOf(id: string): string {
  const s = id.toLowerCase();
  if (/claude/.test(s)) return "anthropic";
  if (/gemini|gemma/.test(s)) return "google";
  if (/^gpt|\/gpt|o\d-|codex/.test(s)) return "openai";
  if (/qwen/.test(s)) return "qwen";
  if (/deepseek/.test(s)) return "deepseek";
  if (/glm/.test(s)) return "zhipu";
  if (/llama/.test(s)) return "meta";
  if (/mistral|mixtral/.test(s)) return "mistral";
  if (/nemotron|nvidia/.test(s)) return "nvidia";
  if (/mimo|xiaomi/.test(s)) return "xiaomi";
  if (/grok/.test(s)) return "xai";
  if (/kimi|moonshot/.test(s)) return "moonshot";
  // a router prefix ("opencode/…", "openrouter/…") says who serves it, not who made it
  return "other";
}

/** "claude-sonnet-5-5" → "Claude Sonnet 5.5" when the gateway gives no name. */
export function prettyModel(id: string) {
  const base = id.split("/").pop() ?? id;
  return base
    .replace(/-(\d+)-(\d+)(?=$|-)/, " $1.$2")
    .split(/[-_]/)
    .map((w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** One entry per model: the gateway often lists the same model twice (e.g. "x" and "provider/x"). */
export function dedupe(list: Discovered[]): Discovered[] {
  const seen = new Set<string>();
  const key = (m: Discovered) => m.label.toLowerCase().replace(/[^a-z0-9]/g, "");
  // plain ids first, so "claude-opus-5.5" wins over "anthropic/claude-opus-5-5"
  const sorted = [...list].sort((a, b) => Number(a.id.includes("/")) - Number(b.id.includes("/")));
  const keep = new Set<string>();
  for (const m of sorted) {
    if (seen.has(key(m))) continue;
    seen.add(key(m));
    keep.add(m.id);
  }
  return list.filter((m) => keep.has(m.id));
}

const glob = (pattern: string) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`, "i");

/** NOOK_AGENT_MODELS as a filter: plain entries allow (globs ok), "-" entries deny. */
export function applyFilter(list: Discovered[], filter = process.env.NOOK_AGENT_MODELS ?? "", def = defaultModel(), open: string[] | null = null): Discovered[] {
  // an admin's explicit list of open models wins over the env filter
  if (open) return list.filter((m) => m.id === def || open.includes(m.id));
  const parts = filter
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const allow = parts.filter((p) => !p.startsWith("-")).map(glob);
  const deny = parts.filter((p) => p.startsWith("-")).map((p) => glob(p.slice(1)));
  return list.filter((m) => m.id === def || ((!allow.length || allow.some((r) => r.test(m.id))) && !deny.some((r) => r.test(m.id))));
}

type Cache = { at: number; ttl: number; list: Discovered[] | null; raw?: RawModel[] | null };
const g = globalThis as { __nookModelsBy?: Map<string, Cache> };
const caches = (g.__nookModelsBy ??= new Map());

/** Forget a gateway's list (a test, a changed key). */
export const forgetModels = (id?: string) => (id ? caches.delete(id) : caches.clear());

/** The gateway's model list (chat models only), cached an hour; null when it has none. */
export async function discover(): Promise<Discovered[] | null> {
  const who = creds();
  const c = caches.get(who.id);
  if (c && Date.now() - c.at < c.ttl) return c.list;
  let list: Discovered[] | null = null;
  let raw: RawModel[] | null = null;
  let ttl = 60 * 60_000;
  try {
    const r = await gatewayFetch(`${who.base}/v1/models?limit=1000`, { headers: anthropicHeaders(who), signal: AbortSignal.timeout(8000) }, who);
    if (!r.ok) throw new Error(String(r.status));
    type Raw = { id: string; display_name?: string; max_tokens?: number; max_input_tokens?: number; capabilities?: Record<string, { supported?: boolean }> };
    // routers often echo the id back as the name ("opencode/x-free"); only a real name is kept
    const nameOf = (m: Raw) => (m.display_name?.trim() && !m.display_name.includes("/") && m.display_name.trim() !== m.id ? m.display_name.trim() : prettyModel(m.id));
    const j = (await r.json()) as { data?: Raw[] };
    raw = (j.data ?? []).map((m) => ({ id: m.id, label: nameOf(m), images: m.capabilities?.image_input?.supported ?? false, structured: m.capabilities?.structured_outputs?.supported ?? false }));
    list = dedupe(
      (j.data ?? [])
        .map((m) => ({
          id: m.id,
          // routers often echo the id back as the name ("opencode/x-free"); only a real name is kept
          label: nameOf(m),
          thinking: m.capabilities?.thinking?.supported ?? true,
          images: m.capabilities?.image_input?.supported ?? true,
          structured: m.capabilities?.structured_outputs?.supported ?? false,
          ...(m.max_tokens ? { maxOutput: m.max_tokens } : {}),
          ...(m.max_input_tokens ? { maxInput: m.max_input_tokens } : {}),
        }))
        .filter(isChatModel),
    );
  } catch {
    ttl = 5 * 60_000; // no list (or no network): try again soon
  }
  caches.set(who.id, { at: Date.now(), ttl, list, raw });
  return list;
}

/** The last discovered list, without waiting (for sync callers). */
const cached = (): Discovered[] | null => caches.get(creds().id)?.list ?? null;

/** Every id the gateway lists, chat or not (embedding, image, speech…), for the model roles. Discovers if needed. */
export type RawModel = { id: string; label?: string; images: boolean; structured: boolean };
export async function gatewayIds(): Promise<RawModel[] | null> {
  await discover();
  return caches.get(creds().id)?.raw ?? null;
}

/** What people may pick. The default is always first. */
export async function listModels(): Promise<AgentModel[]> {
  const found = await discover();
  return offer(found);
}

/** What the gateway says a model takes and writes, in tokens (missing when it doesn't say, or says something impossible). */
export function modelSize(id: string): { context?: number; output?: number } {
  const m = cached()?.find((x) => x.id === id);
  // some lists carry a placeholder (a 4,096-token context on a model that writes 128,000)
  const context = m?.maxInput && m.maxInput >= 32_000 ? m.maxInput : undefined;
  return { ...(context ? { context } : {}), ...(m?.maxOutput ? { output: m.maxOutput } : {}) };
}

/**
 * A model's real size, told to the SDK. It knows Claude's; any other model it takes for one with a 1M context that writes
 * 32,000 tokens (thinking included): a long handout broke off halfway on a model that can write 262,144, and a long
 * conversation would run past the end of one with 200,000. The SDK itself stops at 128,000 written.
 */
export function sizeEnv(id: string): Record<string, string> {
  if (/claude/i.test(id)) return {};
  const { context, output } = modelSize(id);
  return {
    ...(output ? { CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(output) } : {}),
    // both: the first is the size, the second is what compacting goes by
    ...(context ? { CLAUDE_CODE_MAX_CONTEXT_TOKENS: String(context), CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(Math.max(100_000, context)) } : {}),
  };
}

/**
 * Thinking switched off, for a model that isn't Claude. The SDK turns it off by leaving the field out, and a model that
 * thinks unless told not to goes on thinking: the gateway is told. (Claude's newest models always think a little; for
 * them "off" is the lowest effort, which the SDK sends itself.)
 */
export function thinkEnv(id: string, off: boolean): Record<string, string> {
  if (!off || /claude/i.test(id)) return {};
  let own: Record<string, unknown> = {};
  try {
    own = JSON.parse(process.env.CLAUDE_CODE_EXTRA_BODY || "{}") as Record<string, unknown>;
  } catch {}
  return { CLAUDE_CODE_EXTRA_BODY: JSON.stringify({ ...own, thinking: { type: "disabled" } }) };
}

/** What a request asked for, on this model: one that can't think doesn't. */
export const thinkOn = async (id: string, asked: ThinkLevel = DEFAULT_THINK): Promise<ThinkLevel> => (((await listModels()).find((m) => m.id === id)?.thinking ?? true) ? asked : "off");

/** Whether a model takes pictures (unknown models: yes, as the picker assumes). */
export const canSee = async (id: string) => (await listModels()).find((m) => m.id === id)?.images ?? true;

function offer(found: Discovered[] | null): AgentModel[] {
  const def = defaultModel();
  const base: Discovered[] = found ?? fallbackList();
  const own = creds().source === "own";
  const list = own ? base : applyFilter(base, undefined, def, site().models);
  if (!list.some((m) => m.id === def)) list.unshift({ id: def, label: prettyModel(def), thinking: true, images: true, structured: false });
  const ordered = [list.find((m) => m.id === def)!, ...list.filter((m) => m.id !== def)];
  // a model the gateway lists with image input but that failed a real image check (roles.ts) gets no image button
  // (a rate limit or timeout says nothing about the model, so only a real "can't see" counts)
  const seen = (globalThis as { __nookVision?: Map<string, { ok: boolean; reason: string }> }).__nookVision;
  const vk = (id: string) => `${creds().id}|${id}`;
  const blind = (id: string) => !!seen?.get(vk(id)) && !seen.get(vk(id))!.ok && /看不到圖|不接受圖片/.test(seen.get(vk(id))!.reason);
  return ordered.map((m) => ({ id: m.id, label: m.label, thinking: m.thinking, images: m.images && !blind(m.id), structured: m.structured, provider: providerOf(m.id) }));
}

/** Without a model list: the default and the filter's plain (non-glob) names. */
function fallbackList(): Discovered[] {
  const names = (process.env.NOOK_AGENT_MODELS ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter((x) => x && !x.startsWith("-") && !x.includes("*"));
  return [...new Set([defaultModel(), ...names])].map((id) => ({ id, label: prettyModel(id), thinking: true, images: true, structured: false }));
}

export const allowedModels = () => offer(cached()).map((m) => m.id);

/** The model a request asked for when it is offered, the default otherwise. */
export const pickModel = (asked?: string) => (asked && (allowedModels().includes(asked) || (asked === TEST_MODEL && testModelOn())) ? asked : defaultModel());

/** A cheap, quick model from the list: lite / haiku / mini / flash, in that order of preference. */
export function chooseFast(list: Pick<Discovered, "id" | "label">[]): string | null {
  for (const re of [/flash-?lite|lite/i, /haiku/i, /mini|nano|small/i, /flash/i]) {
    const hit = list.find((m) => re.test(m.id) && !m.id.includes("/"));
    if (hit) return hit.id;
  }
  return null;
}

/** NOOK_AGENT_FAST_MODEL, else one picked from the discovered list, else the default. */
export function fastModelId(): string {
  const own = creds().source === "own";
  const set = own ? null : site().fastModel;
  if (set) return set;
  const list = cached();
  return (list && chooseFast(own ? list : applyFilter(list, undefined, defaultModel(), site().models))) || defaultModel();
}
