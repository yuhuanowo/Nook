import { NextResponse, type NextRequest } from "next/server";
import { apiMessage } from "@/i18n/errors";
import { requestLang } from "@/i18n/server";
import { isCrossSite } from "@/lib/http/origin";

/**
 * /admin answers a real 404 to anyone the server says isn't an admin, before the page starts streaming.
 * The page checks again on its own and is the authority: if this early check can't reach
 * /api/admin/whoami (on the container's loopback), it lets the page decide instead of guessing "no".
 * `x-nook-admin-check` says which way it went (ok / denied / unreachable:<why>), for debugging a deploy.
 * It also turns away cookie-carrying writes to /api that another site made (see lib/http/origin.ts).
 */
const INTERNAL = `http://127.0.0.1:${process.env.PORT || "3000"}`;

export async function proxy(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/api/")) {
    // cookie-authenticated writes must come from this site (/api/auth checks its own origin)
    if (req.nextUrl.pathname.startsWith("/api/auth/") || !isCrossSite(req)) return NextResponse.next();
    return Response.json({ error: apiMessage(await requestLang(req), "crossOrigin") }, { status: 403 });
  }
  let verdict: string;
  try {
    const r = await fetch(new URL("/api/admin/whoami", INTERNAL), { headers: { cookie: req.headers.get("cookie") ?? "" }, cache: "no-store", signal: AbortSignal.timeout(4000) });
    const body = r.ok ? ((await r.json().catch(() => null)) as { admin?: boolean } | null) : null;
    verdict = !body ? `unreachable:${r.status}` : body.admin ? "ok" : "denied";
  } catch (e) {
    verdict = `unreachable:${e instanceof Error ? e.name : "error"}`;
    console.error("[nook admin] whoami check failed", e instanceof Error ? e.message : e);
  }
  if (verdict === "denied") {
    // a path no route serves: Next's own 404 page, with status 404
    const res = NextResponse.rewrite(new URL("/_nook-admin-not-found", req.url));
    res.headers.set("x-nook-admin-check", verdict);
    return res;
  }
  const res = NextResponse.next();
  res.headers.set("x-nook-admin-check", verdict);
  return res;
}

export const config = { matcher: ["/admin", "/admin/:path*", "/api/:path*"] };
