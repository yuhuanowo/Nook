import { studyUser } from "../_auth";
import { listMistakes, quizFromMistakes } from "@/lib/study/items";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";
import { jsonOr } from "@/lib/http/body";

/** 錯題本: open mistakes (?subject=), most-missed first; ?resolved=1 for the ones already cleared. */
export async function GET(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const s = new URL(req.url).searchParams;
  return Response.json({ mistakes: await listMistakes(user.id, { subjectId: s.has("subject") ? s.get("subject") || null : undefined, resolved: s.get("resolved") === "1" }) });
}

/** A review quiz from the open mistakes ({ subjectId? }), without a model. */
export async function POST(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const b = (await jsonOr(req, {})) as { subjectId?: string | null };
  const lang = await requestLang(req);
  const quiz = await quizFromMistakes(user.id, { subjectId: b.subjectId, n: 10, lang });
  return quiz ? Response.json({ quiz: { id: quiz.id, title: quiz.title, count: quiz.questions?.length ?? 0 } }) : Response.json({ error: apiMessage(lang, "study.mistakesEmpty") }, { status: 404 });
}
