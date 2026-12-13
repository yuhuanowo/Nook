import { studyUser } from "../_auth";
import { listSources } from "@/lib/study/sources";

/** Web pages kept as sources (?subject=id, or empty for 未分類). */
export async function GET(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const s = new URL(req.url).searchParams;
  return Response.json({ sources: await listSources(user.id, s.has("subject") ? s.get("subject") || null : undefined) });
}
