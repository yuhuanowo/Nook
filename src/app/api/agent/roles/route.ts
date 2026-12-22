import { connection } from "next/server";
import { withUserCreds } from "@/lib/agent/with-user";
import { getUser } from "@/lib/auth/session";
import { localizeRoles, modelRoles } from "@/lib/agent/roles";
import { requestLang } from "@/i18n/server";

/** Which model does what (chat, fast, vision/OCR, embedding, image, transcription, speech), or what to add. */
async function handleGET() {
  await connection();
  const user = await getUser().catch(() => null);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json({ roles: localizeRoles(await modelRoles(), await requestLang()) });
}

export const GET = withUserCreds(handleGET);
