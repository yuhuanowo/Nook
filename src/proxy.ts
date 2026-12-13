import { NextResponse, type NextRequest } from "next/server";

/**
 * /admin answers a real 404 to anyone who isn't an admin, before the page starts streaming
 * (the page checks again on its own). The decision is the server's /api/admin/whoami, asked on the
 * container's own loopback address:
 * - not req.nextUrl.origin: behind the reverse proxy that's the public URL, and the call never came back;
 * - not the session/env directly: the proxy bundle is built without the server's runtime settings
 *   (DATABASE_URL, NOOK_ADMIN_EMAILS), so it can't decide on its own.
 */
const INTERNAL = `http://127.0.0.1:${process.env.PORT || "3000"}`;

export async function proxy(req: NextRequest) {
  const r = await fetch(new URL("/api/admin/whoami", INTERNAL), { headers: { cookie: req.headers.get("cookie") ?? "" }, cache: "no-store" }).catch((e) => {
    console.error("[nook admin] whoami check failed", e instanceof Error ? e.message : e);
    return null;
  });
  const ok = r?.ok && ((await r.json().catch(() => null)) as { admin?: boolean } | null)?.admin;
  if (ok) return NextResponse.next();
  // a path no route serves: Next's own 404 page, with status 404
  return NextResponse.rewrite(new URL("/_nook-admin-not-found", req.url));
}

export const config = { matcher: ["/admin", "/admin/:path*"] };
