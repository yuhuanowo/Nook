import { withUserCreds } from "@/lib/agent/with-user";
import { studyUser } from "../../../_auth";
import { getItem, gradeQuiz, type Answer } from "@/lib/study/items";

/** Hand in a quiz ({ answers: { [questionId]: answer } }): graded (short answers by the fast model), kept, mistakes logged. */
async function handlePOST(req: Request, { params }: RouteContext<"/api/study/items/[id]/attempt">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { answers?: Record<string, Answer> };
  if (!b.answers || typeof b.answers !== "object") return Response.json({ error: "沒有答案" }, { status: 400 });
  try {
    const graded = await gradeQuiz(user.id, id, b.answers);
    const it = await getItem(user.id, id);
    return Response.json({ ...graded, questions: it?.questions ?? [] });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "改不了" }, { status: 404 });
  }
}

export const POST = withUserCreds(handlePOST);
