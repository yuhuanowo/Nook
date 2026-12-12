"use client";

import { useBridge } from "@/engines/bridge/store";
import { sceneName } from "@/engines/scene/sprite/scenes";
import { minutesByDay, streak, todayStats } from "@/features/stats/aggregate";
import { useTimer } from "@/features/timer/store";
import type { StudyContext } from "@/lib/agent/protocol";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";

const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

/** Snapshot of the student's day, read from the local database. */
export async function gatherContext(): Promise<StudyContext> {
  const db = getDb();
  const now = Date.now();
  const today = dayKey(now);
  const [tasks, subjects, exams, sessions, allTasks] = await Promise.all([
    db.tasks.where("day").equals(today).toArray(),
    db.subjects.toArray(),
    db.exams.where("at").above(now).toArray(),
    db.sessions
      .where("startedAt")
      .above(now - 60 * 86_400_000)
      .toArray(),
    db.tasks.toArray(),
  ]);
  const taskTitle = new Map(allTasks.map((x) => [x.id, x.title]));
  const ago = (t: number) => {
    const h = Math.round((now - t) / 3_600_000);
    return h < 1 ? "剛剛" : h < 24 ? `${h} 小時前` : `${Math.round(h / 24)} 天前`;
  };
  const subj = new Map(subjects.map((s) => [s.id, s.name]));
  const live = sessions.filter((s) => !s.deletedAt);
  const t = useTimer.getState();
  const remaining = t.status === "running" && t.endsAt ? t.endsAt - now : t.remainingMs;
  const d = new Date(now);
  return {
    now: `${d.toLocaleString("zh-TW", { hour12: false })}（週${WEEK[d.getDay()]}）`,
    scene: sceneName(useBridge.getState().sceneId),
    timer: { phase: t.phase, status: t.status, remainingMin: Math.round(remaining / 60_000) },
    focusMinutesToday: Math.round(todayStats(live, today).minutes),
    streakDays: streak(minutesByDay(live), today),
    tasks: tasks
      .filter((x) => !x.deletedAt)
      .slice(0, 40)
      .map((x) => ({ title: x.title, done: !!x.completedAt, estimate: x.estimate, pomodorosDone: x.done, subject: x.subjectId ? (subj.get(x.subjectId) ?? null) : null })),
    exams: exams
      .filter((e) => !e.deletedAt)
      .sort((a, b) => a.at - b.at)
      .slice(0, 10)
      .map((e) => ({ name: e.name, inDays: Math.ceil((e.at - now) / 86_400_000) })),
    notes: sessions
      .filter((x) => !x.deletedAt && x.note)
      .sort((a, b) => b.endedAt - a.endedAt)
      .slice(0, 6)
      .map((x) => ({ task: x.taskId ? (taskTitle.get(x.taskId) ?? null) : null, note: x.note.slice(0, 200), ago: ago(x.endedAt) })),
    sounds: Object.entries(useBridge.getState().mix)
      .filter(([, v]) => (v ?? 0) > 0.005)
      .map(([k]) => k),
  };
}
