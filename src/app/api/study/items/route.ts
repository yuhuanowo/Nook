import { studyUser } from "../_auth";
import { listItems, type Kind } from "@/lib/study/items";

/** Notes, study packs and quizzes (?kind=note,pack · ?subject=id, or empty for 未分類). */
export async function GET(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const s = new URL(req.url).searchParams;
  const kinds = (s.get("kind") ?? "").split(",").filter((k): k is Kind => k === "note" || k === "pack" || k === "quiz");
  return Response.json({ items: await listItems(user.id, { kind: kinds.length ? kinds : undefined, subjectId: s.has("subject") ? s.get("subject") || null : undefined }) });
}
