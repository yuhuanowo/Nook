import { studyUser } from "../../_auth";
import { asUser } from "@/lib/agent/creds";
import { markDeliverySeen, runDue, unseenDeliveries } from "@/lib/study/schedule";
import { jsonOr } from "@/lib/http/body";

/**
 * What the reminders said that the student hasn't seen. Opening Nook also runs any reminder whose
 * time passed while no server was ticking (a catch-up; a reminder never runs twice a day).
 */
export async function GET() {
  const user = await studyUser();
  if (user instanceof Response) return user;
  await asUser(user.id, () => runDue(user.id)).catch(() => 0);
  return Response.json({ deliveries: await unseenDeliveries(user.id) });
}

/** { id } — shown. */
export async function PATCH(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const b = (await jsonOr(req, {})) as { id?: string };
  if (b.id) await markDeliverySeen(user.id, b.id);
  return Response.json({ ok: true });
}
