import type { AgentModel } from "./protocol";
import { agentKey } from "./usage";

/*
 * Which models the companion may use. The site pays for every turn, so the
 * browser only ever picks from this server-side list:
 *   NOOK_AGENT_MODEL   the default (claude-opus-5-5 when unset)
 *   NOOK_AGENT_MODELS  optional comma list of extra models people may switch to
 * Names and capabilities come from the gateway's GET /v1/models when it has one.
 */

export const defaultModel = () => process.env.NOOK_AGENT_MODEL?.trim() || "claude-opus-5-5";

export function allowedModels(): string[] {
  const extra = (process.env.NOOK_AGENT_MODELS ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  return [...new Set([defaultModel(), ...extra])].slice(0, 12);
}

/** The model a request asked for when it is offered, the default otherwise. */
export const pickModel = (asked?: string) => (asked && allowedModels().includes(asked) ? asked : defaultModel());

type Info = { label: string; thinking: boolean; images: boolean };
const g = globalThis as { __nookModelInfo?: { at: number; ttl: number; map: Map<string, Info> } };

async function gatewayInfo(): Promise<Map<string, Info>> {
  const c = g.__nookModelInfo;
  if (c && Date.now() - c.at < c.ttl) return c.map;
  const map = new Map<string, Info>();
  let ttl = 60 * 60_000;
  try {
    const base = (process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, "");
    const key = agentKey();
    const auth: Record<string, string> = process.env.ANTHROPIC_API_KEY ? { "x-api-key": key } : key ? { authorization: `Bearer ${key}` } : {};
    const r = await fetch(`${base}/v1/models?limit=1000`, { headers: { ...auth, "anthropic-version": "2023-06-01" }, signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as { data?: { id: string; display_name?: string; capabilities?: { thinking?: { supported?: boolean }; image_input?: { supported?: boolean } } }[] };
    for (const m of j.data ?? [])
      map.set(m.id, { label: m.display_name?.trim() || m.id, thinking: m.capabilities?.thinking?.supported ?? true, images: m.capabilities?.image_input?.supported ?? true });
  } catch {
    ttl = 5 * 60_000; // no list (or no network): plain names, try again soon
  }
  g.__nookModelInfo = { at: Date.now(), ttl, map };
  return map;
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

export async function listModels(): Promise<AgentModel[]> {
  const info = await gatewayInfo();
  return allowedModels().map((id) => {
    const i = info.get(id);
    return { id, label: i?.label ?? prettyModel(id), thinking: i?.thinking ?? true, images: i?.images ?? true };
  });
}

/** Claude models that think adaptively (and reject a fixed budget on newer versions). */
const ADAPTIVE = /^(anthropic\/)?claude-(fable|opus-(4[-.][6-9]|[5-9])|sonnet-(4[-.][6-9]|[5-9])|haiku-[5-9])/;

/** Thinking settings for one turn: a short think by default, a longer one when asked. */
export function thinkingFor(model: string, deep: boolean, supported: boolean) {
  if (!supported) return { thinking: { type: "disabled" as const } };
  if (ADAPTIVE.test(model)) return { thinking: { type: "adaptive" as const, display: "summarized" as const }, effort: deep ? ("high" as const) : ("low" as const) };
  return { thinking: { type: "enabled" as const, budgetTokens: deep ? 6000 : 1200, display: "summarized" as const } };
}
