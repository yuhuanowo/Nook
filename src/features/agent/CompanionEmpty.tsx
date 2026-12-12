"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Sparkles } from "lucide-react";
import { Button } from "@yuhuanowo/yunui";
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

export function CompanionEmpty() {
  const d = useDay();
  const account = useSessionUser((s) => s.user?.name);
  const local = useRoomPrefs((s) => s.name);
  const name = (account || local || "").split(/\s/)[0];
  return (
    <div className="flex w-full flex-col gap-3 py-1">
      <div className="flex items-start gap-2.5">
        <div className="flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-foreground text-background shadow-sm">
          <Sparkles aria-hidden className="size-3.5" />
        </div>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold leading-7">{hello(name || "同學")}</p>
          <p className="text-[13px] text-muted-foreground">{d ? greetingLine(d) : " "}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 pl-[38px]" aria-label="可以這樣開始">
        {(d ? suggestionsFor(d) : []).map((s) => (
          <Button key={s} variant="secondary" size="sm" className="h-auto min-h-7 whitespace-normal px-2.5 py-1 text-left text-xs" onClick={() => void askCompanion(s)}>
            {s}
          </Button>
        ))}
      </div>
    </div>
  );
}
