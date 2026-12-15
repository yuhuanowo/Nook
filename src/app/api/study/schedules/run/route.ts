import { studyUser } from "../../_auth";
import { asUser } from "@/lib/agent/creds";
import { runNow, USES_MODEL, type ScheduleKind } from "@/lib/study/schedule";
import { jsonOr } from "@/lib/http/body";

/** Development only: run one reminder now ({ kind, daysAhead? } — as if that many days had passed), for trying it out and for tests. 404 in production. */
export async function POST(req: Request) {
  if (!(process.env.NODE_ENV !== "production" || process.env.NOOK_E2E === "1")) return new Response("not found", { status: 404 });
  const user = await studyUser();
  if (user instanceof Response) return user;
  const b = (await jsonOr(req, {})) as { kind?: ScheduleKind; daysAhead?: number };
  if (!b.kind || !(b.kind in USES_MODEL)) return Response.json({ error: "bad-kind" }, { status: 400 });
  await asUser(user.id, () => runNow(user.id, b.kind!, Date.now() + Math.max(0, Math.min(60, b.daysAhead ?? 0)) * 86_400_000));
  return Response.json({ ok: true });
}
