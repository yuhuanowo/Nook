import { z } from "zod";
import { getUser } from "@/lib/auth/session";
import { requestLang } from "@/i18n/server";
import { apiMessage, errorText } from "@/i18n/errors";
import { SocialError, acceptFriend, addFriend, createGroup, joinGroup, leaveGroup, removeFriend, socialState, updateGroup } from "@/lib/social/server";
import { jsonOr } from "@/lib/http/body";
import { setPresence } from "@/lib/social/presence";

/*
 * Friends and study groups for signed-in people. One endpoint:
 * GET  ?tz=<minutes east of UTC>  → SocialState
 * POST { action, … }              → do it, then return the fresh SocialState
 */

const Name = z.string().trim().min(1).max(40);
const Goal = z
  .number()
  .int()
  .min(0)
  .max(100 * 60);
const Id = z.string().min(1).max(64);
const Code = z.string().trim().min(4).max(20);
const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Subject = z.object({ name: z.string().trim().min(1).max(30), color: z.string().max(20).optional() });

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add-friend"), code: Code }),
  z.object({ action: z.literal("accept-friend"), userId: Id }),
  z.object({ action: z.literal("remove-friend"), userId: Id }),
  z.object({ action: z.literal("create-group"), name: Name, weeklyGoalMinutes: Goal }),
  z.object({ action: z.literal("join-group"), code: Code }),
  z.object({ action: z.literal("leave-group"), groupId: Id }),
  z.object({ action: z.literal("update-group"), groupId: Id, name: Name.optional(), weeklyGoalMinutes: Goal.optional(), newInvite: z.boolean().optional(), attendanceBy: HHMM.nullable().optional() }),
  // what my timer is doing now (friends and group members see it); answered with nothing, not the whole state
  z.object({
    action: z.literal("presence"),
    state: z.enum(["focus", "break", "paused", "idle"]),
    mode: z.enum(["pomodoro", "stopwatch"]),
    at: z.number().int().positive(),
    since: z.number().int().positive().nullable(),
    endsAt: z.number().int().positive().nullable(),
    subject: Subject.nullable(),
  }),
]);

const tz = (req: Request) => {
  const n = Number(new URL(req.url).searchParams.get("tz"));
  return Number.isFinite(n) && Math.abs(n) <= 14 * 60 ? Math.round(n) : 480;
};
/** the hour the viewer's study day turns (統計 → 一天從幾點開始), 0–8 */
const dayStart = (req: Request) => {
  const n = Number(new URL(req.url).searchParams.get("dayStart"));
  return Number.isInteger(n) && n >= 0 && n <= 8 ? n : 4;
};

const fail = async (e: unknown) => {
  const lang = await requestLang();
  if (e instanceof SocialError) return Response.json({ error: e.code, message: errorText(lang, e) }, { status: e.status });
  console.error("[nook] social", e);
  return Response.json({ error: "server", message: apiMessage(lang, "server") }, { status: 500 });
};

export async function GET(req: Request) {
  if (!process.env.DATABASE_URL) return Response.json({ error: "disabled" }, { status: 503 });
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    return Response.json(await socialState(user.id, tz(req), dayStart(req)));
  } catch (e) {
    return await fail(e);
  }
}

export async function POST(req: Request) {
  if (!process.env.DATABASE_URL) return Response.json({ error: "disabled" }, { status: 503 });
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Action.safeParse(await jsonOr(req, null));
  if (!parsed.success) return Response.json({ error: "invalid", message: apiMessage(await requestLang(), "social.invalid") }, { status: 400 });
  const a = parsed.data;
  if (a.action === "presence") {
    setPresence(user.id, { state: a.state, mode: a.mode, sentAt: a.at, since: a.since, endsAt: a.endsAt, subject: a.subject });
    return new Response(null, { status: 204 });
  }
  try {
    if (a.action === "add-friend") await addFriend(user.id, a.code);
    else if (a.action === "accept-friend") await acceptFriend(user.id, a.userId);
    else if (a.action === "remove-friend") await removeFriend(user.id, a.userId);
    else if (a.action === "create-group") await createGroup(user.id, a.name, a.weeklyGoalMinutes);
    else if (a.action === "join-group") await joinGroup(user.id, a.code);
    else if (a.action === "leave-group") await leaveGroup(user.id, a.groupId);
    else await updateGroup(user.id, a.groupId, a);
    return Response.json(await socialState(user.id, tz(req), dayStart(req)));
  } catch (e) {
    return fail(e);
  }
}
