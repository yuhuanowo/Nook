import { studyUser } from "../_auth";
import { requestLang } from "@/i18n/server";
import { localizeJob } from "@/lib/study/codes";
import { listJobs } from "@/lib/study/jobs";

/** Background work, newest first: what's running, what finished (and whether it was shown yet). */
export async function GET(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const lang = await requestLang(req);
  return Response.json({ jobs: (await listJobs(user.id)).map((j) => localizeJob(lang, j)) });
}
