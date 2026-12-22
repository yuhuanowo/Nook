"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronDown, Target } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Toolbar,
  ToolbarItem,
} from "@yuhuanowo/yunui";
import { useTimer } from "@/features/timer/store";
import { SubjectDot, useSubjects } from "@/features/tasks/subjects";
import { bySubject, fmtMinutes } from "@/features/stats/aggregate";
import { getDb } from "@/lib/db/local";
import { studyDay } from "@/lib/db/types";
import { useNow } from "@/lib/useNow";
import { useRoomUi } from "./store";
import { useTranslations } from "next-intl";

const NONE = "__none";

/**
 * "What is this session for?" Like YPT, a subject is enough: pick one (the ones studied lately first, with
 * today's minutes) and start, no task needed. Today's open tasks are there too; a finished focus counts toward
 * the task. Switching midway keeps the time so far for the old choice (the timer store splits it).
 */
export function FocusTaskPicker() {
  const today = studyDay(useNow(60_000)); // a room left open overnight moves on to the new day
  const tt = useTranslations("room");
  const tasks = useLiveQuery(() => getDb().tasks.where("day").equals(today).toArray(), [today]);
  const [since] = useState(() => Date.now() - 14 * 86_400_000);
  const recent = useLiveQuery(() => getDb().sessions.where("startedAt").aboveOrEqual(since).toArray(), [since]);
  const { active: subjects, byId } = useSubjects();
  const taskId = useTimer((s) => s.taskId);
  const subjectId = useTimer((s) => s.subjectId);
  const open = (tasks ?? []).filter((t) => !t.deletedAt && !t.completedAt).sort((a, b) => a.order - b.order);
  const currentTask = open.find((t) => t.id === taskId);
  const currentSubject = subjectId ? byId.get(subjectId) : undefined;

  // subjects studied lately first (most recent focus), then the rest as created; today's minutes beside each
  const ordered = useMemo(() => {
    const live = (recent ?? []).filter((s) => s.deletedAt == null && s.phase === "focus");
    const last = new Map<string, number>();
    for (const s of live) if (s.subjectId) last.set(s.subjectId, Math.max(last.get(s.subjectId) ?? 0, s.endedAt));
    const todayMin = new Map(bySubject(live, today).map((x) => [x.subjectId, x.minutes] as const));
    return [...subjects].sort((a, b) => (last.get(b.id) ?? 0) - (last.get(a.id) ?? 0)).map((s) => ({ ...s, today: todayMin.get(s.id) ?? 0 }));
  }, [recent, subjects, today]);

  const value = currentTask ? `t:${currentTask.id}` : currentSubject ? `s:${currentSubject.id}` : NONE;
  const label = currentTask ? currentTask.title : currentSubject ? currentSubject.name : tt("task.pick");

  return (
    <Toolbar label={tt("task.bar")}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <ToolbarItem label={tt("task.label")} icon={currentSubject && !currentTask ? <SubjectDot color={currentSubject.color} /> : <Target />} className="max-w-[min(70vw,18rem)] px-3">
            <span className="truncate">{label}</span>
            <ChevronDown className="!size-3.5 opacity-60" />
          </ToolbarItem>
        </DropdownMenuTrigger>
        {/* focus doesn't go back to this button on close: Space should start the timer, not reopen the menu */}
        <DropdownMenuContent align="center" className="max-h-[60vh] w-72 overflow-y-auto" onCloseAutoFocus={(e) => e.preventDefault()}>
          <DropdownMenuRadioGroup
            value={value}
            onValueChange={(v) => {
              if (v.startsWith("t:")) {
                const t = open.find((x) => x.id === v.slice(2));
                useTimer.getState().linkTask(t?.id, t?.subjectId ?? undefined);
              } else if (v.startsWith("s:")) useTimer.getState().linkTask(undefined, v.slice(2));
              else useTimer.getState().linkTask(undefined, undefined);
            }}
          >
            {ordered.length > 0 && (
              <>
                <DropdownMenuLabel>{tt("task.subjects")}</DropdownMenuLabel>
                {ordered.map((s) => (
                  <DropdownMenuRadioItem key={s.id} value={`s:${s.id}`} className="gap-2">
                    <SubjectDot color={s.color} />
                    <span className="truncate">{s.name}</span>
                    {s.today > 0 && <span className="ml-auto pl-3 text-xs text-muted-foreground tabular-nums">{fmtMinutes(s.today)}</span>}
                  </DropdownMenuRadioItem>
                ))}
              </>
            )}
            {open.length > 0 && (
              <>
                {ordered.length > 0 && <DropdownMenuSeparator />}
                <DropdownMenuLabel>{tt("task.today")}</DropdownMenuLabel>
                {open.map((t) => (
                  <DropdownMenuRadioItem key={t.id} value={`t:${t.id}`}>
                    <span className="truncate">{t.title}</span>
                    <span className="ml-auto pl-3 text-xs text-muted-foreground tabular-nums">
                      {t.done}/{t.estimate}
                    </span>
                  </DropdownMenuRadioItem>
                ))}
              </>
            )}
            {(ordered.length > 0 || open.length > 0) && <DropdownMenuSeparator />}
            <DropdownMenuRadioItem value={NONE}>{tt("task.none")}</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          {ordered.length === 0 && open.length === 0 && <DropdownMenuLabel className="font-normal text-muted-foreground">{tt("task.emptyAll")}</DropdownMenuLabel>}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => useRoomUi.getState().openPanel("tasks")}>{tt("task.manage")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </Toolbar>
  );
}
