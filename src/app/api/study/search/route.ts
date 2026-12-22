import { studyUser } from "../_auth";
import { withUserCreds } from "@/lib/agent/with-user";
import { searchLibrary } from "@/lib/study/library";

/** Search the folders (?q=, ?subject=). */
async function handleGET(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const s = new URL(req.url).searchParams;
  const q = (s.get("q") ?? "").trim().slice(0, 200);
  if (!q) return Response.json({ hits: [], mode: "keyword" });
  return Response.json(await searchLibrary(user.id, q, { subjectId: s.has("subject") ? s.get("subject") || null : undefined, limit: 8 }));
}

export const GET = withUserCreds(handleGET);
