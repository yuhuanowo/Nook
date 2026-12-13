import { connection } from "next/server";
import { withUserCreds } from "@/lib/agent/with-user";
import { getUser } from "@/lib/auth/session";
import { modelRoles } from "@/lib/agent/roles";

/** Which model does what (chat, fast, vision/OCR, embedding, image, transcription, speech), or what to add. */
async function handleGET() {
  await connection();
  const user = await getUser().catch(() => null);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json({ roles: await modelRoles() });
}

export const GET = withUserCreds(handleGET);
