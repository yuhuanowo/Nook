"use client";

import { toast } from "@yuhuanowo/yunui";
import { tr } from "@/i18n/translator";
import { useTimer } from "@/features/timer/store";
import type { GroupRun, Reaction } from "@/lib/rooms/protocol";
import { sendRoom, sendRoomFor, useRoomLive } from "./store";

/** The group's end on this device's clock (the room speaks server time). */
const localEnd = (g: GroupRun) => g.endsAt - useRoomLive.getState().skew;

/** Too close to the end to be worth joining (the server refuses too). */
const JOIN_BEFORE_END_MS = 30_000;

/** Join a group focus: once the room has me in it, my own timer counts down to the same moment as everyone else's. */
export async function joinGroup(g: GroupRun) {
  useRoomLive.getState().set({ invite: null });
  const t = tr("social");
  if (localEnd(g) - Date.now() < JOIN_BEFORE_END_MS) return void toast.info(t("group.gone"));
  const r = await sendRoomFor({ type: "group-join", group: g.id });
  if (!r.ok) return void toast.error(t("group.gone"));
  useTimer.getState().startUntil(localEnd(g), g.minutes);
}

/** Ask the room to focus together for `minutes`; my own focus starts when the room confirms it (useRoomConnection). */
export async function startGroup(minutes: number) {
  if (!(await sendRoom({ type: "group-start", minutes }))) toast.error(tr("social")("group.failed"));
}

/** A few words to one member. */
export async function react(to: string, kind: Reaction, name: string) {
  const t = tr("social");
  const r = await sendRoomFor({ type: "react", to, kind });
  if (r.ok) toast.success(t("react.sent", { name, what: t(`react.${kind}`) }));
  else if (r.error === "too-fast") toast.info(t("react.tooFast"));
  else toast.info(t("react.gone", { name }));
}

/**
 * Start my side of a group I began, once: snapshots keep arriving, and the page may be reloaded mid-way (my focus
 * then carries on from where it was, persisted; starting it again would cut it in two). Remembered for this tab.
 */
const STARTED = "nook.group.started";
export function followOwnGroup(g: GroupRun | null, me: string | null) {
  if (!g || !me || g.by !== me) return;
  try {
    if (sessionStorage.getItem(STARTED) === g.id) return;
    sessionStorage.setItem(STARTED, g.id);
  } catch {
    // no sessionStorage: the timer check below still keeps a running focus whole
  }
  const s = useTimer.getState();
  if (s.status === "running" && s.phase === "focus" && s.endsAt && Math.abs(s.endsAt - localEnd(g)) < 5_000) return;
  useTimer.getState().startUntil(localEnd(g), g.minutes);
}

/** The room's campfire: everyone's focus today, in minutes, and how bright it burns. */
export const FIRE_STEPS = [0, 60, 180, 360, 600, 900];
export function fireLevel(totalMin: number) {
  let level = 0;
  for (let i = 1; i < FIRE_STEPS.length; i++) if (totalMin >= FIRE_STEPS[i]) level = i;
  const next = FIRE_STEPS[level + 1] ?? null;
  return { level, next, toNext: next == null ? 0 : next - totalMin, progress: next == null ? 1 : (totalMin - FIRE_STEPS[level]) / (next - FIRE_STEPS[level]) };
}
