import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth/admin";
import { getAuth } from "@/lib/auth/server";

/**
 * /admin answers a real 404 to anyone who isn't an admin, before the page starts streaming
 * (the page checks again on its own). The session is read directly from the request: an HTTP call
 * back to our own origin doesn't work behind the reverse proxy (it 404'd every admin in production).
 */
export async function proxy(req: NextRequest) {
  let ok = false;
  if (process.env.DATABASE_URL) {
    const session = await getAuth()
      .api.getSession({ headers: req.headers })
      .catch((e) => {
        console.error("[nook admin] session check failed", e instanceof Error ? e.message : e);
        return null;
      });
    ok = isAdmin(session?.user as { email?: string | null; role?: string | null; banned?: boolean | null } | undefined);
  }
  if (ok) return NextResponse.next();
  // a path no route serves: Next's own 404 page, with status 404
  return NextResponse.rewrite(new URL("/_nook-admin-not-found", req.url));
}

export const config = { matcher: ["/admin", "/admin/:path*"] };
