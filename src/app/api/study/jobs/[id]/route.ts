import { studyUser } from "../../_auth";
import { requestLang } from "@/i18n/server";
import { localizeJob } from "@/lib/study/codes";
import { cancelJob, getJob, markSeen } from "@/lib/study/jobs";

export async function GET(req: Request, { params }: RouteContext<"/api/study/jobs/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const job = await getJob(user.id, (await params).id);
  return job ? Response.json({ job: localizeJob(await requestLang(req), job) }) : Response.json({ error: "not found" }, { status: 404 });
}

/** { seen: true } once the student saw it finish. */
export async function PATCH(_req: Request, { params }: RouteContext<"/api/study/jobs/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  await markSeen(user.id, (await params).id);
  return Response.json({ ok: true });
}

/** Stop it. */
export async function DELETE(_req: Request, { params }: RouteContext<"/api/study/jobs/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  return Response.json({ ok: await cancelJob(user.id, (await params).id) });
}
