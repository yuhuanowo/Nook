import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth/server";

/** Without a database (local dev, preview) the app still works signed-out. */
const offline = () => !process.env.DATABASE_URL;

export function GET(req: Request) {
  if (offline()) {
    if (new URL(req.url).pathname.endsWith("/get-session")) return Response.json(null);
    return Response.json({ error: "auth-offline" }, { status: 503 });
  }
  return toNextJsHandler(getAuth()).GET(req);
}
export function POST(req: Request) {
  if (offline()) return Response.json({ error: "auth-offline" }, { status: 503 });
  return toNextJsHandler(getAuth()).POST(req);
}
