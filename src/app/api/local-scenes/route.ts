import { readdir } from "node:fs/promises";
import { join } from "node:path";

/**
 * Scenes that exist only on this machine (public/local-scenes, gitignored and
 * dockerignored): artwork we may look at locally but have no licence to publish.
 * Production never lists any.
 */
export async function GET() {
  if (process.env.NODE_ENV === "production") return Response.json([]);
  try {
    const files = await readdir(join(process.cwd(), "public", "local-scenes"));
    return Response.json(files.filter((f) => /\.(gif|webp|png|mp4|webm)$/i.test(f)).sort());
  } catch {
    return Response.json([]);
  }
}
