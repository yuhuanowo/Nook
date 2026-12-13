"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ChatEmptyState } from "@yuhuanowo/yunui/chat";
import { ModelAvatar, getModelDeveloperId } from "@yuhuanowo/yunui/ai";
import { useRoomPrefs } from "@/features/room/store";
import { minutesByDay, streak, todayStats } from "@/features/stats/aggregate";
import { useSessionUser } from "@/lib/auth/session-client";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { askCompanion } from "./chat";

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

function hello(name: string) {
  const h = new Date().getHours();
  const part = h < 5 ? "夜深了" : h < 11 ? "早" : h < 14 ? "午安" : h < 18 ? "下午好" : "晚上好";
  return `${part}，${name}`;
}

export function greetingLine(d: Day) {
  if (d.exam && d.exam.inDays <= 14) return d.exam.inDays === 0 ? `今天就是${d.exam.name}，加油。` : `離${d.exam.name}還有 ${d.exam.inDays} 天。`;
  if (d.minutes > 0) return `今天讀了 ${d.minutes} 分鐘${d.streak > 1 ? `，連續 ${d.streak} 天` : ""}。`;
  if (d.open > 0) return `今天清單上有 ${d.open} 件事。`;
  return "今天想先讀什麼？";
}

export function suggestionsFor(d: Day): string[] {
  const out: string[] = [];
  if (d.exam && d.exam.inDays <= 21) out.push(`幫我排${d.exam.name}的考前計畫`);
  if (d.open >= 2) out.push(`今天這 ${d.open} 件怎麼排比較好？`);
  else if (d.open === 0) out.push("幫我把今天要讀的拆成小任務");
  if (d.minutes > 0) out.push("回顧一下今天讀的");
  out.push(d.minutes >= 90 ? "我有點累了" : "我讀不下去了");
  if (out.length < 4) out.push("考我幾題");
  return out.slice(0, 4);
}

/** The greeting wears the same mark as the answers below it: the model that will reply, in YunUI's rounded tile. */
export function CompanionEmpty({ model }: { model?: { id: string; label?: string } }) {
  const d = useDay();
  const account = useSessionUser((s) => s.user?.name);
  const local = useRoomPrefs((s) => s.name);
  const name = (account || local || "").split(/\s/)[0];
  const maker = model ? getModelDeveloperId(model.id, model.label) : undefined;
  return (
    <ChatEmptyState
      avatar={maker ? <ModelAvatar developer={maker} provider={maker} size={28} /> : undefined}
      title={hello(name || "同學")}
      subtitle={d ? greetingLine(d) : " "}
      suggestions={d ? suggestionsFor(d) : []}
      onSuggest={(text) => void askCompanion(text)}
      labels={{ suggestions: "可以這樣開始" }}
    />
  );
}
