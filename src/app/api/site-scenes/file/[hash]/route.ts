import { readSiteFile, validHash } from "@/lib/scene-packs/server";
import { sniffMedia } from "@/lib/scenes/sniff";

/** One picture of a site scene. Its address is the hash of its bytes, so it can be kept for ever. */
export async function GET(_req: Request, { params }: RouteContext<"/api/site-scenes/file/[hash]">) {
  const { hash } = await params;
  if (!validHash(hash)) return Response.json({ error: "notFound" }, { status: 404 });
  const f = await readSiteFile(hash).catch(() => null);
  if (!f) return Response.json({ error: "notFound" }, { status: 404 });
  // the type is read from the bytes again, whatever was stored
  const kind = sniffMedia(f.bytes);
  if (!kind.ok || kind.kind !== "image") return Response.json({ error: "type" }, { status: 415 });
  return new Response(new Uint8Array(f.bytes), {
    headers: {
      "Content-Type": kind.mime,
      "Content-Length": String(f.bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: `"${hash}"`,
    },
  });
}
