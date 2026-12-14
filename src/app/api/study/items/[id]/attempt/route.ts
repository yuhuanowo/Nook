import { StudyError, studyText } from "@/lib/study/codes";
import { withUserCreds } from "@/lib/agent/with-user";
import { studyUser } from "../../../_auth";
import { getItem, gradeQuiz, type Answer } from "@/lib/study/items";
import { requestLang } from "@/i18n/server";
import { apiMessage, errorText } from "@/i18n/errors";
import { jsonOr } from "@/lib/http/body";

/** Hand in a quiz ({ answers: { [questionId]: answer } }): graded (short answers by the fast model), kept, mistakes logged. */
async function handlePOST(req: Request, { params }: RouteContext<"/api/study/items/[id]/attempt">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const lang = await requestLang(req);
  const { id } = await params;
  const b = (await jsonOr(req, {})) as { answers?: Record<string, Answer> };
  if (!b.answers || typeof b.answers !== "object") return Response.json({ error: apiMessage(lang, "study.noAnswers") }, { status: 400 });
  try {
    const graded = await gradeQuiz(user.id, id, b.answers, lang);
    const it = await getItem(user.id, id);
    return Response.json({ ...graded, questions: it?.questions ?? [] });
  } catch (e) {
    return Response.json({ error: e instanceof StudyError ? studyText(lang, e.text) : errorText(lang, e, "study.gradeFailed") }, { status: 404 });
  }
}

export const POST = withUserCreds(handlePOST);
