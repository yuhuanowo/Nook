"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useTranslations } from "next-intl";
import { ChatEmptyState } from "@yuhuanowo/yunui/chat";
import { ModelAvatar, getModelDeveloperId } from "@yuhuanowo/yunui/ai";
import { useRoomPrefs } from "@/features/room/store";
import { minutesByDay, streak, todayStats } from "@/features/stats/aggregate";
import { useSessionUser } from "@/lib/auth/session-client";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { askCompanion } from "./chat";
import type { StepT } from "./steps";

/** The first screen: a greeting from what it knows, and suggestions built from the student's real day. */

interface Day {
  exam: { name: string; inDays: number } | null;
  open: number;
  done: number;
  minutes: number;
  streak: number;
}

function useDay(): Day | undefined {
  return useLiveQuery(async () => {
    const db = getDb();
    const now = Date.now();
    const today = dayKey(now);
    const [tasks, exams, sessions] = await Promise.all([
      db.tasks.where("day").equals(today).toArray(),
      db.exams.where("at").above(now).toArray(),
      db.sessions
        .where("startedAt")
        .above(now - 60 * 86_400_000)
        .toArray(),
    ]);
    const live = sessions.filter((s) => !s.deletedAt);
    const next = exams.filter((e) => !e.deletedAt).sort((a, b) => a.at - b.at)[0];
    const t = tasks.filter((x) => !x.deletedAt);
    return {
      exam: next ? { name: next.name, inDays: Math.max(0, Math.ceil((next.at - now) / 86_400_000)) } : null,
      open: t.filter((x) => !x.completedAt).length,
      done: t.filter((x) => x.completedAt).length,
      minutes: Math.round(todayStats(live, today).minutes),
      streak: streak(minutesByDay(live), today),
    };
  }, []);
}

function hello(name: string, t: StepT) {
  const h = new Date().getHours();
  const part = h < 5 ? t("empty.partLate") : h < 11 ? t("empty.partMorning") : h < 14 ? t("empty.partNoon") : h < 18 ? t("empty.partAfternoon") : t("empty.partEvening");
  return t("empty.hello", { part, name });
}

export function greetingLine(d: Day, t: StepT) {
  if (d.exam && d.exam.inDays <= 14) return d.exam.inDays === 0 ? t("empty.examToday", { name: d.exam.name }) : t("empty.examAhead", { name: d.exam.name, days: d.exam.inDays });
  if (d.minutes > 0) return t("empty.studied", { minutes: d.minutes, streak: d.streak > 1 ? t("empty.streakPart", { days: d.streak }) : "" });
  if (d.open > 0) return t("empty.onList", { count: d.open });
  return t("empty.askToday");
}

/** The suggestions are sent as the student's own message, so they read as the student would say them. */
export function suggestionsFor(d: Day, t: StepT): string[] {
  const out: string[] = [];
  if (d.exam && d.exam.inDays <= 21) out.push(t("empty.sugExam", { name: d.exam.name }));
  if (d.open >= 2) out.push(t("empty.sugOpen", { count: d.open }));
  else if (d.open === 0) out.push(t("empty.sugNoOpen"));
  if (d.minutes > 0) out.push(t("empty.sugReview"));
  out.push(d.minutes >= 90 ? t("empty.sugTired") : t("empty.sugStuck"));
  if (out.length < 4) out.push(t("empty.sugQuiz"));
  return out.slice(0, 4);
}

/** The greeting wears the same mark as the answers below it: the model that will reply, in YunUI's rounded tile. */
export function CompanionEmpty({ model }: { model?: { id: string; label?: string } }) {
  const t = useTranslations("companion");
  const ts = t as unknown as StepT;
  const d = useDay();
  const account = useSessionUser((s) => s.user?.name);
  const local = useRoomPrefs((s) => s.name);
  const name = (account || local || "").split(/\s/)[0];
  const maker = model ? getModelDeveloperId(model.id, model.label) : undefined;
  return (
    <ChatEmptyState
      avatar={maker ? <ModelAvatar developer={maker} provider={maker} size={28} /> : undefined}
      title={hello(name || t("empty.friend"), ts)}
      subtitle={d ? greetingLine(d, ts) : " "}
      suggestions={d ? suggestionsFor(d, ts) : []}
      onSuggest={(text) => void askCompanion(text)}
      labels={{ suggestions: t("empty.ways") }}
    />
  );
}
