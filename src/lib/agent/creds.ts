import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { open } from "@/lib/calendar/secret";
import { guardedFetch } from "@/lib/net/guarded-fetch";
import { checkPublicUrl } from "@/lib/net/safe-url";
import { getServerDb } from "@/lib/db/server";
import { userAiSettings } from "@/lib/db/schema";

/*
 * Whose gateway a model call goes to. Nook's (ANTHROPIC_BASE_URL + its key), or the student's
 * own key and base URL (BYOK, 設定 → 帳號 → 讀書夥伴 → 用自己的金鑰). A request runs inside
 * withCreds(), and everything below it — the Agent SDK session's env, model discovery, roles,
 * OCR, embeddings, usage records — reads creds() instead of process.env, so work started by a
 * request (background jobs included) stays on the same key.
 */

interface Creds {
  source: "nook" | "own";
  base: string;
  key: string;
  /** who the work is for (usage is recorded against them); null = signed out */
  userId: string | null;
  /** a cache key: discovery, roles and checks are kept per gateway + key */
  id: string;
  /** for Nook's key: the env name it came from (the SDK reads ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN) */
  keyKind: "api-key" | "auth-token";
}

const als = new AsyncLocalStorage<Creds>();

export function nookCreds(userId: string | null = null): Creds {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  return {
    source: "nook",
    base: (process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, ""),
    key: apiKey || process.env.ANTHROPIC_AUTH_TOKEN || "",
    userId,
    id: "nook",
    keyKind: apiKey || !process.env.ANTHROPIC_AUTH_TOKEN ? "api-key" : "auth-token",
  };
}

export function ownCreds(userId: string, base: string, key: string): Creds {
  const b = base.replace(/\/+$/, "");
  return { source: "own", base: b, key, userId, id: `own:${createHash("sha256").update(`${b}\n${key}`).digest("hex").slice(0, 16)}`, keyKind: "api-key" };
}

/** The credentials for the work in progress (Nook's when nothing set them). */
export const creds = (): Creds => als.getStore() ?? nookCreds();

/**
 * fetch() to the gateway of the work in progress. A person's own address goes through the SSRF guard: pinned to the
 * address that was checked, every redirect checked again, so a name that answers public for the check and internal
 * for the call (DNS rebinding) reaches nothing inside. The site's own gateway is the operator's choice: plain fetch.
 */
export async function gatewayFetch(url: string, init: RequestInit = {}, who: Creds = creds()): Promise<Response> {
  if (who.source !== "own") return fetch(url, init);
  if (init.body instanceof FormData) {
    // the guard sends bytes: encode the form here, keeping the boundary its content type names
    const encoded = new Response(init.body);
    const headers = new Headers(init.headers);
    headers.set("content-type", encoded.headers.get("content-type") ?? "multipart/form-data");
    return guardedFetch(url, { ...init, headers, body: Buffer.from(await encoded.arrayBuffer()) }, { what: "gateway" });
  }
  return guardedFetch(url, init, { what: "gateway" });
}

export const withCreds = <T>(c: Creds, fn: () => T): T => als.run(c, fn);

/** Headers for the Anthropic-style endpoints (/v1/messages, /v1/models). */
export function anthropicHeaders(c = creds()): Record<string, string> {
  if (!c.key) return { "anthropic-version": "2023-06-01" };
  return { "anthropic-version": "2023-06-01", ...(c.keyKind === "auth-token" ? { authorization: `Bearer ${c.key}` } : { "x-api-key": c.key }) };
}

/** Headers for the OpenAI-style endpoints a gateway also serves (/v1/embeddings, /v1/images, /v1/audio). */
export function openaiHeaders(c = creds()): Record<string, string> {
  return c.key ? { authorization: `Bearer ${c.key}`, "x-api-key": c.key } : {};
}

/** The env the Agent SDK's CLI runs with for these credentials. */
export function credsEnv(c = creds()): Record<string, string | undefined> {
  if (c.source === "nook") return {};
  return { ANTHROPIC_BASE_URL: c.base, ANTHROPIC_API_KEY: c.key, ANTHROPIC_AUTH_TOKEN: undefined };
}

/* ------------------------------ a person's own key ------------------------------ */

/** where a run goes when its saved gateway address fails the check: nothing resolves here */
const REFUSED_BASE = "https://gateway-refused.invalid";

type Cached = { at: number; c: Creds };
const g = globalThis as { __nookCreds?: Map<string, Cached> };
const cache = (g.__nookCreds ??= new Map());

export const forgetCreds = (userId: string) => cache.delete(userId);

/** The credentials for a person's companion: their own key when they set one and chose to use it. */
export async function credsFor(userId: string | null): Promise<Creds> {
  if (!userId || !process.env.DATABASE_URL) return nookCreds(userId);
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < 30_000) return hit.c;
  let c = nookCreds(userId);
  try {
    const [row] = await getServerDb()
      .select({ ownKey: userAiSettings.ownKey, ownBase: userAiSettings.ownBase, useOwn: userAiSettings.useOwn })
      .from(userAiSettings)
      .where(eq(userAiSettings.userId, userId));
    if (row?.useOwn && row.ownKey && row.ownBase) {
      let key = "";
      try {
        key = open(row.ownKey, "nook-byok");
      } catch {
        // sealed under another BETTER_AUTH_SECRET: their key, unreadable — calls fail and say so (never Nook's quietly)
      }
      // the saved address is checked again on every load (DNS may have changed since it was saved); a refused one
      // never receives the key, and the run fails against a name that doesn't resolve rather than falling back to Nook's
      const base = await checkPublicUrl(row.ownBase, "gateway").then(
        (u) => u.replace(/\/+$/, ""),
        () => {
          console.warn("[nook] a saved BYOK gateway address is no longer a public https address; calls to it are refused");
          return REFUSED_BASE;
        },
      );
      c = ownCreds(userId, base, base === REFUSED_BASE ? "" : key);
    }
  } catch {
    /* no table yet: Nook's */
  }
  cache.set(userId, { at: Date.now(), c });
  return c;
}

/** "••••abcd" */
export const mask = (last4: string | null | undefined) => (last4 ? `••••${last4}` : "");

/** Run `fn` as this person: their credentials (own key or Nook's) and the current site settings. */
export async function asUser<T>(userId: string | null, fn: () => Promise<T>): Promise<T> {
  const { loadSite } = await import("./site");
  await loadSite();
  return withCreds(await credsFor(userId), fn);
}
