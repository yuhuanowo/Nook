import { createHash } from "node:crypto";
import { connection } from "next/server";
import { publicScenes } from "@/lib/scene-packs/server";

/**
 * The scenes the site's admin has switched on, in order. Everyone reads this on the first load, so it is cached
 * by the server, by the browser for a short while, and answered with a 304 when nothing changed.
 */
export async function GET(req: Request) {
  // per request (it answers If-None-Match); the list itself is cached in publicScenes. Without this the
  // build prerendered it, and with a database reachable at build time that read the headers and failed
  await connection();
  const { version, scenes } = await publicScenes().catch(() => ({ version: "none", scenes: [] }));
  const etag = `"${createHash("sha1").update(version).digest("hex").slice(0, 16)}"`;
  const headers = { ETag: etag, "Cache-Control": "public, max-age=30, stale-while-revalidate=600", "X-Content-Type-Options": "nosniff" };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return Response.json({ version, scenes }, { headers });
}
