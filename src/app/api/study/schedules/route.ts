import { studyUser } from "../_auth";
import { getSchedules, saveSchedule, USES_MODEL, type ScheduleKind } from "@/lib/study/schedule";
import { jsonOr } from "@/lib/http/body";

/** The student's reminders (each off until turned on), and which ones use a model. */
export async function GET() {
  const user = await studyUser();
  if (user instanceof Response) return user;
  return Response.json({ schedules: await getSchedules(user.id), usesModel: USES_MODEL });
}

/** Change one: { kind, enabled?, time? "HH:MM", weekday? 0–6, timeZone? IANA zone }. */
export async function PATCH(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const b = (await jsonOr(req, {})) as { kind?: ScheduleKind; enabled?: boolean; time?: string; weekday?: number; timeZone?: string };
  if (!b.kind || !(b.kind in USES_MODEL)) return Response.json({ error: "bad-kind" }, { status: 400 });
  return Response.json({ schedules: await saveSchedule(user.id, b.kind, { enabled: b.enabled, time: b.time, weekday: b.weekday, timeZone: b.timeZone }) });
}
