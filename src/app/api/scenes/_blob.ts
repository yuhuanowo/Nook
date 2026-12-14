import { readBlob } from "@/lib/scenes/server";
import { failed, sceneUser, validId } from "./_auth";

/** Bytes of a scene, only to its owner, as the type they really are and never as anything a page could run. */
export async function serveBlob(params: Promise<{ id: string }>, part: "file" | "thumb") {
  const user = await sceneUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!validId(id)) return Response.json({ error: "notFound" }, { status: 404 });
  const r = await readBlob(user.id, id, part);
  if (!r.ok) return failed(r);
  return new Response(new Uint8Array(r.bytes), {
    headers: {
      "Content-Type": r.mime,
      "Content-Length": String(r.bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
      // an id's bytes never change; private so a shared cache never keeps someone's picture
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
