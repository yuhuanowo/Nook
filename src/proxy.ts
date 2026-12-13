import { NextResponse, type NextRequest } from "next/server";

/**
 * /admin answers a real 404 to anyone who isn't an admin, before the page starts streaming
 * (the page checks again on its own). The decision is the server's /api/admin/whoami.
 */
export async function proxy(req: NextRequest) {
  const r = await fetch(new URL("/api/admin/whoami", req.nextUrl.origin), { headers: { cookie: req.headers.get("cookie") ?? "" }, cache: "no-store" }).catch(() => null);
  const ok = r?.ok && ((await r.json().catch(() => null)) as { admin?: boolean } | null)?.admin;
  if (ok) return NextResponse.next();
  // a path no route serves: Next's own 404 page, with status 404
  return NextResponse.rewrite(new URL("/_nook-admin-not-found", req.url));
}

export const config = { matcher: ["/admin", "/admin/:path*"] };
