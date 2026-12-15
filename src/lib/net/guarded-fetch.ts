import http from "node:http";
import https from "node:https";
import { Readable, Transform } from "node:stream";
import zlib from "node:zlib";
import { allowPrivate, resolvePublic, UrlError, type UrlWhat } from "./safe-url";

/*
 * fetch for addresses a person typed in. The guard and the connection use the same answer: the host is
 * resolved once, every address must be public, and the socket is then opened to exactly that address
 * (the name is only used for TLS and the Host header), so DNS can't change its mind between check and use
 * (rebinding). Every redirect goes through the same steps. Plain node:http(s), so it works in Next's Node runtime.
 */

export interface GuardedOptions {
  what?: UrlWhat | "calendar";
  /** abort with a refusal when the body would pass this many bytes */
  maxBytes?: number;
  maxRedirects?: number;
}

export class TooBigError extends Error {
  constructor() {
    super("response too large");
  }
}

type Resolver = (host: string) => Promise<{ address: string; family: 4 | 6 }[]>;
/** the resolver can be swapped in tests (never in production code) */
let resolver: Resolver = resolvePublic;
export const _setResolver = (r: Resolver | null) => void (resolver = r ?? resolvePublic);

const REDIRECT = new Set([301, 302, 303, 307, 308]);

function headerList(h: HeadersInit | undefined): Headers {
  return new Headers(h);
}

async function bodyBytes(body: BodyInit | null | undefined): Promise<Buffer | undefined> {
  if (body == null) return undefined;
  if (typeof body === "string") return Buffer.from(body);
  return Buffer.from(await new Response(body).arrayBuffer());
}

function once(
  url: URL,
  method: string,
  headers: Headers,
  body: Buffer | undefined,
  addr: { address: string; family: number } | null,
  signal: AbortSignal | undefined,
  maxBytes: number | undefined,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    const h: Record<string, string> = {};
    headers.forEach((v, k) => (h[k] = v));
    if (!h["accept-encoding"]) h["accept-encoding"] = "gzip, deflate, br";
    if (body && !h["content-length"]) h["content-length"] = String(body.length);
    const req = mod.request(
      url,
      {
        method,
        headers: h,
        signal,
        // connect to the address that was checked; never look the name up again
        ...(addr
          ? {
              lookup: ((_h: string, o: { all?: boolean }, cb: (...a: unknown[]) => void) =>
                o?.all ? cb(null, [{ address: addr.address, family: addr.family }]) : cb(null, addr.address, addr.family)) as never,
            }
          : {}),
      },
      (res) => {
        let stream: Readable = res;
        const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
        if (enc === "gzip" || enc === "x-gzip") stream = res.pipe(zlib.createGunzip());
        else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
        else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());
        if (stream !== res) res.on("error", (e) => stream.destroy(e));
        if (maxBytes != null) {
          let n = 0;
          const cap = new Transform({
            transform(chunk: Buffer, _e, cb) {
              n += chunk.length;
              cb(n > maxBytes ? new TooBigError() : null, chunk);
            },
          });
          stream.on("error", (e) => cap.destroy(e));
          stream = stream.pipe(cap);
        }
        const out = new Headers();
        for (const [k, v] of Object.entries(res.headers)) for (const x of Array.isArray(v) ? v : v == null ? [] : [v]) out.append(k, x);
        if (enc) out.delete("content-encoding");
        out.delete("content-length");
        const status = res.statusCode ?? 502;
        const empty = status === 204 || status === 205 || status === 304 || method === "HEAD";
        if (empty) res.resume();
        const r = new Response(empty ? null : (Readable.toWeb(stream) as ReadableStream), { status, statusText: res.statusMessage ?? "", headers: out });
        Object.defineProperty(r, "url", { value: url.href });
        resolve(r);
      },
    );
    req.on("error", (e) => reject(signal?.aborted ? signal.reason : e));
    if (body) req.write(body);
    req.end();
  });
}

/** fetch() with the SSRF guard: https only (http only when private targets are allowed), public addresses only, pinned. */
export async function guardedFetch(input: string | URL | Request, init: RequestInit = {}, opts: GuardedOptions = {}): Promise<Response> {
  const req = input instanceof Request ? input : null;
  let url = new URL(req ? req.url : String(input));
  let method = (init.method ?? req?.method ?? "GET").toUpperCase();
  let headers = headerList(init.headers ?? req?.headers);
  let body = await bodyBytes(
    (init.body as BodyInit | null | undefined) ??
      (req
        ? await req
            .clone()
            .arrayBuffer()
            .then((b) => (b.byteLength ? b : null))
        : null),
  );
  const follow = (init.redirect ?? "follow") === "follow";
  const lax = allowPrivate();
  const limit = opts.maxRedirects ?? 5;
  for (let hop = 0; ; hop++) {
    if (url.protocol !== "https:" && !(lax && url.protocol === "http:")) throw new UrlError(`url.httpsOnly.${opts.what ?? "server"}`);
    if (url.username || url.password) throw new UrlError("url.credentials");
    let addr: { address: string; family: number } | null = null;
    if (!lax) {
      const found = await resolver(url.hostname);
      if (!found.length) throw new UrlError("url.notFound");
      addr = found[0];
    }
    const res = await once(url, method, headers, body, addr, init.signal ?? undefined, opts.maxBytes);
    const loc = res.headers.get("location");
    if (!follow || !REDIRECT.has(res.status) || !loc) return res;
    await res.body?.cancel().catch(() => {});
    if (hop >= limit) throw new TypeError("too many redirects");
    const next = new URL(loc, url);
    if (next.origin !== url.origin) {
      headers = new Headers(headers);
      headers.delete("authorization");
      headers.delete("cookie");
    }
    // the same rules fetch applies: a 303 (and a POST after 301/302) continues as GET without the body
    if (res.status === 303 ? method !== "HEAD" : (res.status === 301 || res.status === 302) && method === "POST") {
      method = "GET";
      body = undefined;
      headers = new Headers(headers);
      headers.delete("content-type");
      headers.delete("content-length");
    }
    url = next;
  }
}

/** Same as guardedFetch, shaped like fetch for libraries that take one (tsdav). */
export const guardedFetchFor = (opts: GuardedOptions = {}) => ((i: string | URL | Request, init?: RequestInit) => guardedFetch(i, init, opts)) as typeof fetch;
