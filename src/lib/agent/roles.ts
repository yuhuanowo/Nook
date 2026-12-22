import { defaultModel, fastModelId, gatewayIds, prettyModel, testModelOn, type RawModel } from "./models";
import { creds, gatewayFetch, openaiHeaders } from "./creds";
import { apiMessage, hasKey } from "@/i18n/errors";
import type { Lang } from "@/i18n/lang";

/*
 * Model roles: which model does what. Each role is resolved from the gateway's /v1/models
 * plus a light probe of the endpoint it needs, cached with the model list (an hour), and
 * can be pinned with an env var:
 *   chat           NOOK_AGENT_MODEL          the conversation
 *   fast           NOOK_AGENT_FAST_MODEL     titles, nudges, memory
 *   vision         NOOK_AGENT_VISION_MODEL   reads photos and scanned pages (OCR)
 *   embedding      NOOK_AGENT_EMBED_MODEL    meaning search over materials and memory
 *   image          NOOK_AGENT_IMAGE_MODEL    diagrams for study packs (asks first)
 *   transcription  NOOK_AGENT_ASR_MODEL      lecture recordings → text
 *   speech         NOOK_AGENT_TTS_MODEL      reads cards aloud (else the browser's voice)
 * A role with no model is reported as missing with what to add, never faked.
 */

type Role = "chat" | "fast" | "vision" | "embedding" | "image" | "transcription" | "speech";

interface RoleInfo {
  role: Role;
  model: string | null;
  label: string | null;
  /** "env" pinned, "found" from the gateway's list, "missing" nothing usable */
  source: "env" | "found" | "missing";
  /** When missing: what the gateway needs (shown in settings). */
  hint?: string;
  /** What runs instead when no model can (vision: 本機辨識). */
  fallback?: string;
  /** Models that claim the ability but refused real work (set aside for an hour), or whose route isn't there, and why. */
  failed?: { model: string; label: string; reason: string }[];
}

const ENV: Record<Role, string> = {
  chat: "NOOK_AGENT_MODEL",
  fast: "NOOK_AGENT_FAST_MODEL",
  vision: "NOOK_AGENT_VISION_MODEL",
  embedding: "NOOK_AGENT_EMBED_MODEL",
  image: "NOOK_AGENT_IMAGE_MODEL",
  transcription: "NOOK_AGENT_ASR_MODEL",
  speech: "NOOK_AGENT_TTS_MODEL",
};

const HINT: Record<Role, string> = {
  chat: "",
  fast: "",
  vision: "roles.hint.vision",
  embedding: "roles.hint.embedding",
  image: "roles.hint.image",
  transcription: "roles.hint.transcription",
  speech: "roles.hint.speech",
};

const plain = (m: RawModel) => !m.id.includes("/");

/**
 * Vision candidates in order of preference: the chat model when the gateway says it takes images,
 * then other image-input models with structured output, quick capable families first. From the gateway's own
 * capability list; a model that then refuses a real picture is set aside (reportRoleFailure). Pure, for tests.
 */
export function visionCandidates(list: RawModel[], chat: string): string[] {
  const seeing = list.filter((m) => m.images && plain(m) && !/embed|(^|-)image-|imagen|dall-?e/i.test(m.id));
  const rank = (m: RawModel) => {
    if (!m.structured) return 9;
    if (/gemini-[\d.]+-flash$/i.test(m.id)) return 0;
    if (/gemini.*flash/i.test(m.id) && !/lite/i.test(m.id)) return 1;
    if (/gpt/i.test(m.id)) return 2;
    if (/gemini/i.test(m.id)) return 3;
    return 4;
  };
  const out = seeing
    .filter((m) => m.id !== chat)
    .sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))
    .map((m) => m.id);
  // the chat model first: it is the one the gateway is sure to serve (and quota is shared with the conversation anyway)
  return seeing.some((m) => m.id === chat) ? [chat, ...out] : out;
}

/** Back-compat: the first candidate by metadata alone. */
export const chooseVision = (list: RawModel[], chat: string) => visionCandidates(list, chat)[0] ?? null;

/*
 * What a model can do comes from the gateway's /v1/models (capabilities.image_input…) and the names it lists, or
 * from the env pins — never from sample calls made just to find out (they cost a request each, and a probe image
 * drawn on a server without fonts came out blank and failed every model). A model that fails at real work in a
 * way that says it can't (a 4xx, not a rate limit or a timeout) is set aside for an hour: reportRoleFailure.
 */
type Demotion = { reason: string; at: number };
const dg = globalThis as { __nookRoleDemotions?: Map<string, Demotion> };
const demotions = (dg.__nookRoleDemotions ??= new Map());
const DEMOTION_MS = 60 * 60_000;
const demoKey = (role: Role, model: string) => `${creds().id}|${role}|${model}`;
const demoted = (role: Role, model: string) => {
  const d = demotions.get(demoKey(role, model));
  return d && Date.now() - d.at < DEMOTION_MS ? d : null;
};

/**
 * A model refused real work for a role (OCR sent a picture and got "no images here", embeddings answered 404…).
 * Transient trouble (429, 5xx, timeouts) is not reported: the next call simply tries again. The role then moves to
 * the next candidate for an hour, and settings show why.
 */
export function reportRoleFailure(role: Role, model: string, status: number, detail = "") {
  if (status === 429 || status >= 500 || status === 0) return;
  demotions.set(demoKey(role, model), { reason: `roles.reason.failedInUse|${status}`, at: Date.now() });
  console.warn(`[nook] ${model} set aside for ${role} for an hour after a real ${status}: ${detail.slice(0, 160)}`);
  resetRoles(creds().id);
}

/** Candidates by name for the endpoint roles. Pure, for tests. */
export function candidates(list: RawModel[], role: "embedding" | "image" | "transcription" | "speech"): string[] {
  const re = { embedding: /embed/i, image: /(^|[-/])image(-|$)|imagen|dall-?e/i, transcription: /whisper|transcri|(^|-)asr/i, speech: /(^|[-/])tts|speech/i }[role];
  const hits = list.filter((m) => re.test(m.id));
  return [...hits.filter(plain), ...hits.filter((m) => !plain(m))].map((m) => m.id);
}

export const gatewayBase = () => creds().base;
/** OpenAI-style endpoints (/v1/embeddings, /v1/images, /v1/audio) on the current gateway. */
export const gatewayHeaders = (): Record<string, string> => openaiHeaders();

/**
 * Is this endpoint served? An empty body tells us without spending anything: 400/422 means the
 * route validated our (empty) request, so a provider is behind it; 404/501/503 means nothing is.
 */
async function routeServed(path: string): Promise<boolean> {
  try {
    const r = await gatewayFetch(`${gatewayBase()}${path}`, { method: "POST", headers: { ...gatewayHeaders(), "content-type": "application/json" }, body: "{}", signal: AbortSignal.timeout(6000) });
    return r.status === 400 || r.status === 422 || r.ok;
  } catch {
    return false;
  }
}

type Cache = { at: number; ttl: number; roles: RoleInfo[] };
/** per gateway + key (Nook's, or a student's own) */
const g = globalThis as { __nookRolesBy?: Map<string, Cache>; __nookRolesPendingBy?: Map<string, Promise<RoleInfo[]>> };
const roleCache = (g.__nookRolesBy ??= new Map());
const rolePending = (g.__nookRolesPendingBy ??= new Map());

/** Forget the cached roles (tests, or after the gateway changed). */
export const resetRoles = (id?: string) => {
  if (id) {
    roleCache.delete(id);
    rolePending.delete(id);
  } else {
    roleCache.clear();
    rolePending.clear();
  }
};

let labels = new Map<string, string>();
const info = (role: Role, model: string | null, source: RoleInfo["source"]): RoleInfo => ({
  role,
  model,
  label: model ? (labels.get(model) ?? prettyModel(model)) : null,
  source,
  ...(source === "missing" ? { hint: HINT[role] } : {}),
});

async function resolve(): Promise<RoleInfo[]> {
  const list = (await gatewayIds()) ?? [];
  labels = new Map(list.map((m) => [m.id, m.label ?? prettyModel(m.id)]));
  const env = (r: Role) => process.env[ENV[r]]?.trim() || null;
  const out: RoleInfo[] = [];
  const chat = defaultModel();
  out.push(info("chat", chat, env("chat") ? "env" : "found"));
  out.push(info("fast", fastModelId(), env("fast") ? "env" : "found"));
  // vision: the first model the gateway says takes images (the chat model first), minus any set aside after a real refusal
  const failed: NonNullable<RoleInfo["failed"]> = [];
  // "off" keeps OCR local (Tesseract) on purpose
  const off = /^(off|none|local)$/i.test(env("vision") ?? "");
  let vision: string | null = off ? null : env("vision");
  if (!vision && !off) {
    for (const m of visionCandidates(list, chat)) {
      const d = demoted("vision", m);
      if (!d) {
        vision = m;
        break;
      }
      failed.push({ model: m, label: labels.get(m) ?? prettyModel(m), reason: d.reason });
    }
  }
  out.push({ ...info("vision", vision, env("vision") ? "env" : vision ? "found" : "missing"), fallback: "roles.fallback.vision", ...(failed.length ? { failed } : {}) });

  // the endpoint roles: env wins; else the first model named for it whose route is there (an empty request: free)
  const probes = await Promise.all(
    (["embedding", "image", "transcription", "speech"] as const).map(async (role) => {
      const pinned = env(role);
      if (pinned) return info(role, pinned, "env");
      const names = candidates(list, role);
      const usable = names.filter((n) => !demoted(role, n));
      const aside = names.filter((n) => demoted(role, n)).map((n) => ({ model: n, label: labels.get(n) ?? prettyModel(n), reason: demoted(role, n)!.reason }));
      if (!usable.length) return { ...info(role, null, "missing"), ...(aside.length ? { failed: aside } : {}) };
      const path = { embedding: "/v1/embeddings", image: "/v1/images/generations", transcription: "/v1/audio/transcriptions", speech: "/v1/audio/speech" }[role];
      if (!(await routeServed(path)))
        return { ...info(role, null, "missing"), failed: [{ model: usable[0], label: labels.get(usable[0]) ?? prettyModel(usable[0]), reason: "roles.reason.noProvider" }] };
      return { ...info(role, usable[0], "found"), ...(aside.length ? { failed: aside } : {}) };
    }),
  );
  return [...out, ...probes];
}

/** Every role and its model, cached an hour (5 minutes when the gateway gave nothing). */
export async function modelRoles(): Promise<RoleInfo[]> {
  const id = creds().id;
  const c = roleCache.get(id);
  if (c && Date.now() - c.at < c.ttl) return c.roles;
  if (testModelOn() && process.env.NOOK_ROLES_FIXTURE) return JSON.parse(process.env.NOOK_ROLES_FIXTURE) as RoleInfo[];
  const p =
    rolePending.get(id) ??
    resolve()
      .then((roles) => {
        // nothing found: look again soon (the gateway may still be starting)
        const empty = roles.every((r) => r.source === "missing" || r.role === "chat" || r.role === "fast");
        roleCache.set(id, { at: Date.now(), ttl: empty ? 5 * 60_000 : 60 * 60_000, roles });
        return roles;
      })
      .finally(() => {
        rolePending.delete(id);
      });
  rolePending.set(id, p);
  return p;
}

/** One role's model, or null when nothing can do it. */
export async function roleModel(role: Role): Promise<string | null> {
  return (await modelRoles()).find((r) => r.role === role)?.model ?? null;
}

/** The texts an earlier probe stored before the keys existed (still in memory until it is probed again), as keys. */
const LEGACY: [RegExp, string][] = [
  [/^生圖還沒接上（(\d+)）$/, "roles.reason.imageNotWired|$1"],
  [/^暫時被限流$/, "roles.reason.rateLimited"],
  [/^不接受圖片$/, "roles.reason.notImage"],
  [/^看不到圖/, "roles.reason.cantSee"],
  [/^逾時$/, "roles.reason.timeout"],
  [/^連不上$/, "roles.reason.unreachable"],
  [/^沒有回傳圖片$/, "roles.reason.noImage"],
  [/^閘道上這個端點還沒接供應商$/, "roles.reason.noProvider"],
  [/^HTTP (\d+)$/, "roles.reason.http|$1"],
];

/** The keys stored above, in the request's language ("roles.reason.imageNotWired|503" carries one argument). */
export function localizeRoles(roles: RoleInfo[], lang: Lang): RoleInfo[] {
  const say = (v?: string) => {
    if (!v) return v;
    const legacy = LEGACY.find(([re]) => re.test(v));
    const [key, arg] = legacy ? v.replace(legacy[0], legacy[1]).split("|") : v.split("|");
    return hasKey(lang, key) ? apiMessage(lang, key, arg ? { status: arg } : undefined) : v;
  };
  return roles.map((r) => ({
    ...r,
    // a hint depends only on its role, so an old Chinese one still gets the right English
    ...(r.hint ? { hint: hasKey(lang, r.hint) || r.hint.startsWith("roles.") ? say(r.hint) : say(`roles.hint.${r.role}`) } : {}),
    ...(r.fallback ? { fallback: say(r.fallback) } : {}),
    ...(r.failed ? { failed: r.failed.map((f) => ({ ...f, reason: say(f.reason) ?? f.reason })) } : {}),
  }));
}
