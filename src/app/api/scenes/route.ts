import { rateLimit } from "@/lib/rate-limit";
import { readCappedForm } from "@/lib/http/body";
import { MAX_FILE_BYTES, MAX_SCENES, MAX_THUMB_BYTES, MAX_TOTAL_BYTES } from "@/lib/scenes/limits";
import { NewSceneSchema } from "@/lib/scenes/schema";
import { createScene, listScenes } from "@/lib/scenes/server";
import { failed, sceneUser } from "./_auth";

const uploads = rateLimit(30, 60_000);
/** the file, the thumbnail and a little form overhead */
const MAX_BODY = MAX_FILE_BYTES + MAX_THUMB_BYTES + 64 * 1024;

/** Every scene of the signed-in person (deleted ones as tombstones), how much they use and the limits. */
export async function GET() {
  const user = await sceneUser();
  if (user instanceof Response) return user;
  const list = await listScenes(user.id);
  return Response.json({ scenes: list.scenes, used: list.used, count: list.count, limits: { scenes: MAX_SCENES, total: MAX_TOTAL_BYTES, file: MAX_FILE_BYTES } });
}

/** Add a scene (multipart: meta as JSON, file, thumb). Sending the same id again changes nothing. */
export async function POST(req: Request) {
  const user = await sceneUser();
  if (user instanceof Response) return user;
  if (!uploads(user.id)) return Response.json({ error: "rate" }, { status: 429 });
  const form = await readCappedForm(req, MAX_BODY);
  if (form === "too-big") return Response.json({ error: "tooBig" }, { status: 413 });
  const file = form?.get("file");
  const thumb = form?.get("thumb");
  const meta = form?.get("meta");
  if (!(file instanceof File) || !(thumb instanceof File) || typeof meta !== "string") return Response.json({ error: "bad" }, { status: 400 });
  if (file.size > MAX_FILE_BYTES || thumb.size > MAX_THUMB_BYTES) return Response.json({ error: "tooBig" }, { status: 413 });
  let parsed;
  try {
    parsed = NewSceneSchema.safeParse(JSON.parse(meta));
  } catch {
    parsed = null;
  }
  if (!parsed?.success) return Response.json({ error: "bad" }, { status: 400 });
  const r = await createScene(user.id, parsed.data, new Uint8Array(await file.arrayBuffer()), new Uint8Array(await thumb.arrayBuffer()));
  if (!r.ok) return failed(r);
  return Response.json({ scene: r.scene }, { status: r.created ? 201 : 200 });
}
