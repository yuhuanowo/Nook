"use client";

import { useBridge } from "@/engines/bridge/store";
import { getSpriteScene, sceneName, spriteName } from "@/engines/scene/sprite/scenes";
import { getSiteScenes } from "@/engines/scene/sprite/site-registry";
import { listCustomNames } from "@/lib/scenes/registry";
import { customSceneId } from "@/lib/scenes/types";
import { useAlarms } from "@/features/alarms/store";
import { applyMix } from "@/features/mixer/actions";
import { useRoomPrefs, type Mode } from "@/features/room/store";
import { typeOf, useWidgets } from "@/features/widgets/store";
import { timer } from "@/features/rooms/timer";
import { minutesByDay, streak, todayStats } from "@/features/stats/aggregate";
import { useTimer, type Phase } from "@/features/timer/store";
import { PAGE_TOOLS, isPageTool, type PageResult, type Undo } from "@/lib/agent/tool-specs";
import { createExam, createTask, getDb, restore, setTaskCompleted, softDelete, updateTask } from "@/lib/db/local";
import { dayKey, type Task } from "@/lib/db/types";
import { z } from "zod";
import { tr } from "@/i18n/translator";
import type { StepT } from "./steps";

/** The companion's words for what a tool did, in the room's language at the moment it ran. */
const pt: StepT = (key, values) => (tr("companion") as unknown as StepT)(key, values);

/*
 * The companion's hands and eyes on this page. Each tool runs against the student's
 * own data (Dexie, the stores) and answers with what really happened: the new ids and
 * state for the model, a short line for the student, and how to take it back.
 */

const DAY = 86_400_000;
const nowMin = (t: number) => Math.round(t / 60_000);

async function subjects() {
  return (await getDb().subjects.toArray()).filter((s) => !s.deletedAt);
}
async function subjectId(name: string | null | undefined) {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  return (await subjects()).find((s) => s.name.toLowerCase() === n || s.name.toLowerCase().includes(n))?.id ?? null;
}
const taskOut = (t: Task, subj: Map<string, string>) => ({
  id: t.id,
  title: t.title,
  day: t.day,
  done: !!t.completedAt,
  estimate: t.estimate,
  pomodorosDone: t.done,
  subject: t.subjectId ? (subj.get(t.subjectId) ?? null) : null,
});

type Run = (input: never) => Promise<PageResult>;

const TOOLS: Record<keyof typeof PAGE_TOOLS, Run> = {
  async get_today() {
    const db = getDb();
    const today = dayKey();
    const [tasks, sessions, subj] = await Promise.all([
      db.tasks.where("day").equals(today).toArray(),
      db.sessions
        .where("startedAt")
        .above(Date.now() - 60 * DAY)
        .toArray(),
      subjects(),
    ]);
    const names = new Map(subj.map((s) => [s.id, s.name]));
    const live = sessions.filter((s) => !s.deletedAt);
    const t = useTimer.getState();
    const remaining = t.status === "running" && t.endsAt ? t.endsAt - Date.now() : t.remainingMs;
    return {
      ok: true,
      result: {
        today,
        tasks: tasks.filter((x) => !x.deletedAt).map((x) => taskOut(x, names)),
        focusMinutesToday: Math.round(todayStats(live, today).minutes),
        streakDays: streak(minutesByDay(live), today),
        timer: { phase: t.phase, status: t.status, remainingMin: nowMin(remaining), minutes: t.minutes, taskId: t.taskId ?? null },
      },
      summary: pt("page.getToday"),
    };
  },
  async get_tasks(input: { from?: string; to?: string; subject?: string; backlog?: boolean }) {
    const db = getDb();
    const names = new Map((await subjects()).map((s) => [s.id, s.name]));
    let rows = (await db.tasks.toArray()).filter((t) => !t.deletedAt);
    if (input.backlog) rows = rows.filter((t) => t.day === null);
    else {
      const from = input.from ?? dayKey();
      const to = input.to ?? from;
      rows = rows.filter((t) => t.day !== null && t.day >= from && t.day <= to);
    }
    if (input.subject) {
      const sid = await subjectId(input.subject);
      rows = rows.filter((t) => t.subjectId === sid);
    }
    rows.sort((a, b) => (a.day ?? "").localeCompare(b.day ?? "") || a.order - b.order);
    return { ok: true, result: { tasks: rows.slice(0, 80).map((t) => taskOut(t, names)), total: rows.length }, summary: pt("page.getTasks", { count: rows.length }) };
  },
  async get_sessions(input: { from: string; to: string }) {
    const db = getDb();
    const names = new Map((await subjects()).map((s) => [s.id, s.name]));
    const allTasks = new Map((await db.tasks.toArray()).map((t) => [t.id, t]));
    const from = new Date(`${input.from}T00:00:00`).getTime();
    const to = new Date(`${input.to}T23:59:59`).getTime();
    const rows = (await db.sessions.where("startedAt").between(from, to, true, true).toArray()).filter((s) => !s.deletedAt && s.phase === "focus");
    const byDay: Record<string, number> = {};
    const bySubject: Record<string, number> = {};
    for (const s of rows) {
      const d = dayKey(s.startedAt);
      const m = s.durationMs / 60_000;
      byDay[d] = Math.round((byDay[d] ?? 0) + m);
      const sid = s.subjectId ?? (s.taskId ? allTasks.get(s.taskId)?.subjectId : null);
      const name = sid ? (names.get(sid) ?? pt("page.otherSubject")) : pt("page.noSubject");
      bySubject[name] = Math.round((bySubject[name] ?? 0) + m);
    }
    const notes = rows
      .filter((s) => s.note)
      .slice(-12)
      .map((s) => ({ day: dayKey(s.startedAt), task: s.taskId ? (allTasks.get(s.taskId)?.title ?? null) : null, note: s.note.slice(0, 200) }));
    const total = Object.values(byDay).reduce((a, b) => a + b, 0);
    return {
      ok: true,
      result: { minutesByDay: byDay, minutesBySubject: bySubject, sessions: rows.length, totalMinutes: total, notes },
      summary: pt("page.getSessions", { from: input.from, to: input.to, total }),
    };
  },
  async get_exams() {
    const now = Date.now();
    const names = new Map((await subjects()).map((s) => [s.id, s.name]));
    const rows = (await getDb().exams.where("at").above(now).toArray()).filter((e) => !e.deletedAt).sort((a, b) => a.at - b.at);
    return {
      ok: true,
      result: {
        exams: rows.slice(0, 12).map((e) => ({ id: e.id, name: e.name, day: dayKey(e.at), inDays: Math.ceil((e.at - now) / DAY), subject: e.subjectId ? (names.get(e.subjectId) ?? null) : null })),
      },
      summary: pt("page.getExams", { count: rows.length }),
    };
  },
  async get_subjects() {
    const s = await subjects();
    return { ok: true, result: { subjects: s.map((x) => ({ id: x.id, name: x.name })) }, summary: pt("page.getSubjects", { count: s.length }) };
  },
  async get_room() {
    const b = useBridge.getState();
    const t = useTimer.getState();
    return {
      ok: true,
      result: {
        scene: { id: b.sceneId, name: sceneName(b.sceneId) },
        // scenes the site added (scene packs): pick one with set_scene by id or name
        siteScenes: getSiteScenes().map((s) => ({ id: s.id, name: spriteName(s) })),
        // the person's own pictures: pick one by name or id with set_scene
        customScenes: listCustomNames().map((n) => ({ id: customSceneId(n.id), name: n.name })),
        sounds: b.mix,
        soundOn: b.soundOn,
        page: useRoomPrefs.getState().mode,
        timer: { minutes: t.minutes, roundsBeforeLong: t.roundsBeforeLong },
      },
      summary: pt("page.getRoom"),
    };
  },

  async add_tasks(input: { tasks: { title: string; estimate?: number; day?: string | null; subject?: string }[] }) {
    const today = dayKey();
    const made: { id: string; title: string; day: string | null }[] = [];
    for (const t of input.tasks) {
      const row = await createTask({ title: t.title.trim(), day: t.day === undefined ? today : t.day, estimate: t.estimate ?? 1, subjectId: await subjectId(t.subject) });
      made.push({ id: row.id, title: row.title, day: row.day });
    }
    return { ok: true, result: { added: made }, summary: pt("page.addTasks", { count: made.length }), undo: { kind: "delete_tasks", ids: made.map((m) => m.id) } };
  },
  async update_task(input: { id: string; title?: string; estimate?: number; day?: string | null; subject?: string | null }) {
    const row = await getDb().tasks.get(input.id);
    if (!row || row.deletedAt) return { ok: false, error: pt("page.taskMissing", { id: input.id }) };
    const patch: Partial<Task> = {};
    if (input.title) patch.title = input.title;
    if (input.estimate) patch.estimate = input.estimate;
    if (input.day !== undefined) patch.day = input.day;
    if (input.subject !== undefined) patch.subjectId = await subjectId(input.subject);
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, row[k as keyof Task]]));
    await updateTask(row.id, patch);
    return { ok: true, result: { id: row.id, ...patch }, summary: pt("page.updated", { title: row.title }), undo: { kind: "restore_tasks", rows: [{ id: row.id, patch: before }] } };
  },
  async complete_task(input: { id?: string; title?: string }) {
    const db = getDb();
    let row = input.id ? await db.tasks.get(input.id) : undefined;
    if (!row && input.title) {
      const want = input.title.trim().toLowerCase();
      const today = (await db.tasks.where("day").equals(dayKey()).toArray()).filter((t) => !t.deletedAt && !t.completedAt);
      row = today.find((t) => t.title.toLowerCase().includes(want)) ?? today.find((t) => want.includes(t.title.toLowerCase()));
    }
    if (!row || row.deletedAt) return { ok: false, error: pt("page.notFound", { title: input.title ?? input.id ?? "" }) };
    if (row.completedAt) return { ok: true, result: { id: row.id, alreadyDone: true }, summary: pt("page.alreadyDone", { title: row.title }) };
    await setTaskCompleted(row.id, true);
    return {
      ok: true,
      result: { id: row.id, completed: true },
      summary: pt("page.completed", { title: row.title }),
      undo: { kind: "restore_tasks", rows: [{ id: row.id, patch: { completedAt: null } }] },
    };
  },
  async reschedule(input: { ids: string[]; day: string | null }) {
    const db = getDb();
    const rows: { id: string; patch: Record<string, unknown> }[] = [];
    const missing: string[] = [];
    for (const id of input.ids) {
      const row = await db.tasks.get(id);
      if (!row || row.deletedAt) {
        missing.push(id);
        continue;
      }
      rows.push({ id, patch: { day: row.day } });
      await updateTask(id, { day: input.day });
    }
    if (!rows.length) return { ok: false, error: pt("page.noneFound") };
    return {
      ok: true,
      result: { moved: rows.length, missing, day: input.day },
      summary: pt("page.moved", { count: rows.length, day: input.day ?? pt("titles.todoDay") }),
      undo: { kind: "restore_tasks", rows },
    };
  },
  async start_focus(input: { minutes?: number; taskId?: string }) {
    const t = useTimer.getState();
    const was = { phase: t.phase, status: t.status, minutes: t.minutes.focus, mode: useRoomPrefs.getState().mode };
    if (t.roomId && input.minutes) return { ok: false, error: pt("page.hostSetsTimer") };
    if (input.minutes && !t.roomId) t.configure({ minutes: { ...t.minutes, focus: input.minutes } });
    if (input.taskId) {
      const task = await getDb().tasks.get(input.taskId);
      if (task) t.linkTask(task.id, task.subjectId ?? undefined);
    }
    if (t.phase !== "focus" && !t.roomId) t.setPhase("focus");
    useRoomPrefs.getState().set({ mode: "focus" });
    if (useTimer.getState().status !== "running") timer.start();
    const s = useTimer.getState();
    return { ok: true, result: { status: s.status, minutes: s.minutes.focus, endsAt: s.endsAt }, summary: pt("page.startedFocus", { minutes: s.minutes.focus }), undo: { kind: "timer", was } };
  },
  async pause_timer() {
    const t = useTimer.getState();
    if (t.status !== "running") return { ok: true, result: { status: t.status }, summary: pt("page.wasNotRunning") };
    timer.pause();
    return { ok: true, result: { status: useTimer.getState().status }, summary: pt("page.paused"), undo: { kind: "timer", was: { phase: t.phase, status: "running" } } };
  },
  async set_soundscape(input: { sounds: Record<string, number> }) {
    const before = { ...useBridge.getState().mix };
    applyMix(input.sounds);
    return { ok: true, result: { mix: useBridge.getState().mix }, summary: pt("page.soundsChanged"), undo: { kind: "soundscape", mix: before as Record<string, number> } };
  },
  async set_scene(input: { sceneId: string }) {
    const before = useBridge.getState().sceneId;
    // one of the person's own scenes, by id or by the name they gave it
    const want = input.sceneId.trim().toLowerCase();
    const own = listCustomNames().find((n) => customSceneId(n.id) === input.sceneId || n.id === input.sceneId || n.name.toLowerCase() === want);
    const site = own ? undefined : getSiteScenes().find((s) => s.id === input.sceneId || Object.values(s.names ?? {}).some((n) => n.toLowerCase() === want));
    const id = own ? customSceneId(own.id) : (site?.id ?? input.sceneId);
    useBridge.getState().setScene(id);
    return {
      ok: true,
      result: { sceneId: id },
      summary: pt("page.sceneChanged", { name: own ? own.name : site ? spriteName(site) : getSpriteScene(id).name }),
      undo: { kind: "scene", sceneId: before },
    };
  },
  async add_exam(input: { name: string; day: string; time?: string; subject?: string }) {
    const at = new Date(`${input.day}T${input.time ?? "09:00"}:00`).getTime();
    if (!Number.isFinite(at)) return { ok: false, error: pt("page.badDate") };
    const row = await createExam({ name: input.name, at, subjectId: await subjectId(input.subject) });
    return { ok: true, result: { id: row.id, name: row.name, day: input.day }, summary: pt("page.examAdded", { name: row.name }), undo: { kind: "delete_exam", id: row.id } };
  },
  async set_alarm(input: { time: string; label: string }) {
    const s = useAlarms.getState();
    s.addAlarm({ kind: "reminder", label: input.label, time: input.time, days: [] });
    const added = useAlarms.getState().alarms.at(-1)!;
    return { ok: true, result: { id: added.id, time: added.time }, summary: pt("page.reminderSet", { time: input.time, label: input.label }), undo: { kind: "remove_alarm", id: added.id } };
  },
  async pin_note(input: { text: string }) {
    useAlarms.getState().addPin(input.text);
    const pin = useAlarms.getState().pins.at(-1)!;
    return { ok: true, result: { id: pin.id }, summary: pt("page.pinned", { text: input.text }), undo: { kind: "remove_pin", id: pin.id } };
  },
  async add_flashcards(input: { cards: { front: string; back: string }[] }) {
    const w = useWidgets.getState();
    // the first 單字卡 widget on any page (主畫面 first); none yet → put one on 主畫面
    const pages = ["desk", "home", "focus", "ambient"] as const;
    let key = pages.flatMap((p) => w.boards[p].ids).find((k) => typeOf(k) === "cards");
    const created = !key;
    if (!key) key = w.add("desk", "cards", "m");
    type Card = { id: string; front: string; back: string; known?: boolean };
    const before = useWidgets.getState().data[key] as Card[] | undefined;
    const have = new Set((before ?? []).map((c) => c.front.trim().toLowerCase()));
    const fresh = input.cards.filter((c) => !have.has(c.front.trim().toLowerCase()));
    const next = [...(before ?? []), ...fresh.map((c) => ({ id: Math.random().toString(36).slice(2, 9), front: c.front.trim(), back: c.back.trim() }))].slice(-200);
    useWidgets.getState().setData(key, next);
    return {
      ok: true,
      result: { added: fresh.length, skipped: input.cards.length - fresh.length, total: next.length, widgetCreated: created },
      summary: pt("page.cardsAdded", { count: fresh.length, where: created ? pt("page.onHome") : "" }),
      undo: { kind: "flashcards", key, before: before ?? null, created },
    };
  },
};

/** Run one tool the companion called (validated with the same schema the server described it with). */
export async function runPageTool(name: string, input: unknown): Promise<PageResult> {
  if (!isPageTool(name)) return { ok: false, error: pt("page.noTool", { name }) };
  const parsed = z.object(PAGE_TOOLS[name].input).safeParse(input ?? {});
  if (!parsed.success) return { ok: false, error: pt("page.badInput", { message: parsed.error.issues[0]?.message ?? "" }) };
  try {
    return await TOOLS[name](parsed.data as never);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : pt("page.failed") };
  }
}

/** Take back one thing the companion did. Runs here, without the model. */
export async function undoStep(u: Undo): Promise<string> {
  switch (u.kind) {
    case "delete_tasks":
      for (const id of u.ids) await softDelete("tasks", id);
      return pt("undo.deletedTasks", { count: u.ids.length });
    case "restore_tasks":
      for (const r of u.rows) {
        const row = await getDb().tasks.get(r.id);
        if (row?.deletedAt) await restore("tasks", r.id);
        await updateTask(r.id, r.patch as Partial<Task>);
      }
      return pt("undo.tasksRestored");
    case "delete_exam":
      await softDelete("exams", u.id);
      return pt("undo.examDeleted");
    case "timer": {
      const t = useTimer.getState();
      if (u.was.status !== "running" && t.status === "running") timer.pause();
      if (u.was.status === "running" && t.status !== "running") timer.start();
      if (u.was.minutes && !t.roomId) t.configure({ minutes: { ...t.minutes, focus: u.was.minutes } });
      if (u.was.phase && u.was.phase !== t.phase && !t.roomId && u.was.status !== "running") t.setPhase(u.was.phase as Phase);
      if (u.was.mode) useRoomPrefs.getState().set({ mode: u.was.mode as Mode });
      return pt("undo.timerRestored");
    }
    case "soundscape":
      applyMix(u.mix);
      return pt("undo.soundsRestored");
    case "scene":
      useBridge.getState().setScene(u.sceneId);
      return pt("undo.sceneRestored");
    case "remove_alarm":
      useAlarms.getState().removeAlarm(u.id);
      return pt("undo.reminderRemoved");
    case "remove_pin":
      useAlarms.getState().removePin(u.id);
      return pt("undo.pinRemoved");
    case "flashcards":
      if (u.created) useWidgets.getState().remove("desk", u.key);
      useWidgets.getState().setData(u.key, u.before ?? undefined);
      return pt("undo.cardsRestored");
  }
}
