import { defaultModel, fastModelId, gatewayIds, prettyModel, testModelOn, type RawModel } from "./models";
import { anthropicHeaders, creds, openaiHeaders } from "./creds";
import { recordUsage } from "./usage";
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

export type Role = "chat" | "fast" | "vision" | "embedding" | "image" | "transcription" | "speech";
export const ROLES: Role[] = ["chat", "fast", "vision", "embedding", "image", "transcription", "speech"];

export interface RoleInfo {
  role: Role;
  model: string | null;
  label: string | null;
  /** "env" pinned, "found" discovered and probed, "missing" nothing usable */
  source: "env" | "found" | "missing";
  /** When missing: what the gateway needs (shown in settings). */
  hint?: string;
  /** What runs instead when no model can (vision: 本機辨識). */
  fallback?: string;
  /** Models that claim the ability but failed a real check, and why. */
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
 * then other image-input models with structured output, quick capable families first. Metadata only — each is then checked for real
 * (visionWorks), because a provider can list image_input without accepting images. Pure, for tests.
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

/** A 160×48 PNG reading "NOOK 483", made once: the vision check asks the model to read it. */
let probePng: Promise<Buffer> | null = null;
function probeImage() {
  probePng ??= import("@napi-rs/canvas").then(({ createCanvas }) => {
    const c = createCanvas(160, 48);
    const x = c.getContext("2d");
    x.fillStyle = "#fff";
    x.fillRect(0, 0, 160, 48);
    x.fillStyle = "#000";
    x.font = "bold 28px sans-serif";
    x.fillText("NOOK 483", 8, 34);
    return c.toBuffer("image/png");
  });
  return probePng;
}

type Verdict = { ok: boolean; reason: string; at: number };
const vg = globalThis as { __nookVision?: Map<string, Verdict> };
const verdicts = (vg.__nookVision ??= new Map());
/** A pass is trusted for an hour; a failure (often a rate limit) is retried after 5 minutes. */
const VERDICT_TTL = { ok: 60 * 60_000, fail: 5 * 60_000 };

/** The model's last vision check, if still fresh (sync, for the model menu). */
export function visionVerdict(model: string): boolean | undefined {
  const v = verdicts.get(`${creds().id}|${model}`);
  return v && Date.now() - v.at < (v.ok ? VERDICT_TTL.ok : VERDICT_TTL.fail) ? v.ok : undefined;
}

/** Send the probe image and check the answer reads it. Cached per model. */
export async function visionWorks(model: string): Promise<Verdict> {
  const vkey = `${creds().id}|${model}`;
  const v = verdicts.get(vkey);
  if (v && Date.now() - v.at < (v.ok ? VERDICT_TTL.ok : VERDICT_TTL.fail)) return v;
  let out: Verdict;
  try {
    const png = await probeImage();
    const r = await fetch(`${gatewayBase()}/v1/messages`, {
      method: "POST",
      headers: { ...anthropicHeaders(), "content-type": "application/json" },
      body: JSON.stringify({
        model,
        // room for a thinking model to think before it answers (40 tokens left Gemini with an empty reply)
        max_tokens: 400,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/png", data: png.toString("base64") } },
              { type: "text", text: "What text is in this image? Reply with the text only." },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) {
      const body = (await r.text()).slice(0, 300);
      out = {
        ok: false,
        at: Date.now(),
        reason: r.status === 429 || /rate|quota|limit/i.test(body) ? "roles.reason.rateLimited" : r.status === 400 ? "roles.reason.notImage" : `roles.reason.http|${r.status}`,
      };
    } else {
      const j = (await r.json()) as { content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
      await recordUsage({ kind: "check", model, inputTokens: j.usage?.input_tokens, outputTokens: j.usage?.output_tokens, costUsd: null });
      const text = (j.content ?? [])
        .filter((c) => c.type === "text")
        .map((c) => c.text)
        .join(" ");
      out = /483/.test(text) ? { ok: true, at: Date.now(), reason: "" } : { ok: false, at: Date.now(), reason: "roles.reason.cantSee" };
    }
  } catch (e) {
    out = { ok: false, at: Date.now(), reason: e instanceof Error && e.name === "TimeoutError" ? "roles.reason.timeout" : "roles.reason.unreachable" };
  }
  verdicts.set(vkey, out);
  return out;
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
    const r = await fetch(`${gatewayBase()}${path}`, { method: "POST", headers: { ...gatewayHeaders(), "content-type": "application/json" }, body: "{}", signal: AbortSignal.timeout(6000) });
    return r.status === 400 || r.status === 422 || r.ok;
  } catch {
    return false;
  }
}

/** The embedding model actually answers (a two-word input costs next to nothing). */
async function embeds(model: string): Promise<boolean> {
  try {
    const r = await fetch(`${gatewayBase()}/v1/embeddings`, {
      method: "POST",
      headers: { ...gatewayHeaders(), "content-type": "application/json" },
      body: JSON.stringify({ model, input: ["ping"] }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return false;
    const j = (await r.json()) as { data?: { embedding?: number[] }[] };
    return (j.data?.[0]?.embedding?.length ?? 0) > 0;
  } catch {
    return false;
  }
}

const ig = globalThis as { __nookImageGen?: Map<string, Verdict> };
const imageVerdicts = (ig.__nookImageGen ??= new Map());

/** Does the image model actually produce an image? One small, low-quality request; trusted a day, a failure rechecked in an hour. */
async function generates(model: string): Promise<Verdict> {
  const ikey = `${creds().id}|${model}`;
  const v = imageVerdicts.get(ikey);
  if (v && Date.now() - v.at < (v.ok ? 24 * 60 * 60_000 : 60 * 60_000)) return v;
  let out: Verdict;
  try {
    const r = await fetch(`${gatewayBase()}/v1/images/generations`, {
      method: "POST",
      headers: { ...gatewayHeaders(), "content-type": "application/json" },
      body: JSON.stringify({ model, prompt: "a small black dot on a white background", n: 1, size: "1024x1024", quality: "low" }),
      signal: AbortSignal.timeout(90_000),
    });
    const j = r.ok ? ((await r.json().catch(() => null)) as { data?: { b64_json?: string; url?: string }[] } | null) : null;
    out =
      j?.data?.[0]?.b64_json || j?.data?.[0]?.url
        ? { ok: true, at: Date.now(), reason: "" }
        : { ok: false, at: Date.now(), reason: r.ok ? "roles.reason.noImage" : `roles.reason.imageNotWired|${r.status}` };
  } catch (e) {
    out = { ok: false, at: Date.now(), reason: e instanceof Error && e.name === "TimeoutError" ? "roles.reason.timeout" : "roles.reason.unreachable" };
  }
  imageVerdicts.set(ikey, out);
  return out;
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
  // vision: the first candidate that actually reads the probe image; the chat model is always checked too (the composer's image button depends on it)
  const failed: NonNullable<RoleInfo["failed"]> = [];
  // "off" keeps OCR local (Tesseract) on purpose
  const off = /^(off|none|local)$/i.test(env("vision") ?? "");
  let vision: string | null = off ? null : env("vision");
  const chatCheck = !off && list.some((m) => m.id === chat && m.images) ? visionWorks(chat) : null;
  if (!vision && !off) {
    for (const m of visionCandidates(list, chat).slice(0, 4)) {
      const v = await visionWorks(m);
      if (v.ok) {
        vision = m;
        break;
      }
      failed.push({ model: m, label: labels.get(m) ?? prettyModel(m), reason: v.reason });
    }
  }
  const cv = await chatCheck;
  if (cv && !cv.ok && !failed.some((f) => f.model === chat)) failed.push({ model: chat, label: labels.get(chat) ?? prettyModel(chat), reason: cv.reason });
  out.push({ ...info("vision", vision, env("vision") ? "env" : vision ? "found" : "missing"), fallback: "roles.fallback.vision", ...(failed.length ? { failed } : {}) });

  // the endpoint roles: env wins; else the first named candidate whose route is served
  const probes = await Promise.all(
    (["embedding", "image", "transcription", "speech"] as const).map(async (role) => {
      const pinned = env(role);
      if (pinned) return info(role, pinned, "env");
      const names = candidates(list, role);
      if (!names.length) return info(role, null, "missing");
      if (role === "embedding") {
        for (const n of names.slice(0, 3)) if (await embeds(n)) return info(role, n, "found");
        return info(role, null, "missing");
      }
      const path = { image: "/v1/images/generations", transcription: "/v1/audio/transcriptions", speech: "/v1/audio/speech" }[role];
      if (!(await routeServed(path))) return { ...info(role, null, "missing"), failed: [{ model: names[0], label: labels.get(names[0]) ?? prettyModel(names[0]), reason: "roles.reason.noProvider" }] };
      // an empty request only proves the route validates; image generation is checked for real (one small image, a day)
      if (role === "image") {
        const v = await generates(names[0]);
        if (!v.ok) return { ...info(role, null, "missing"), failed: [{ model: names[0], label: labels.get(names[0]) ?? prettyModel(names[0]), reason: v.reason }] };
      }
      return info(role, names[0], "found");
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
        // nothing found, or a vision model that only failed for now (rate limit): look again soon
        const empty = roles.every((r) => r.source === "missing" || r.role === "chat" || r.role === "fast") || roles.some((r) => r.role === "vision" && !r.model && r.failed?.length);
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
