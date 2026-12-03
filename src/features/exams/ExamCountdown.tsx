"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { CalendarClock, Pencil, Plus, Trash2 } from "lucide-react";
import { Button, IconButton, Input, Popover, PopoverContent, PopoverTrigger, cn, toast } from "@yuhuanowo/yunui";
import { SubjectPicker } from "@/features/tasks/subjects";
import { createExam, getDb, softDelete, updateExam } from "@/lib/db/local";
import type { Exam } from "@/lib/db/types";
import { formatCountdown, toLocalInput } from "./countdown";

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

const defaultAt = () => {
  const d = new Date(Date.now() + 7 * 86_400_000);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
};

/** Compact pill showing the nearest upcoming exam; click opens the manage list. */
export function ExamCountdown({ className }: { className?: string }) {
  const now = useNow();
  const rows = useLiveQuery(() => getDb().exams.toArray(), []);
  const exams = useMemo(() => (rows ?? []).filter((e) => e.deletedAt == null).sort((a, b) => a.at - b.at), [rows]);
  const next = exams.find((e) => e.at > now);

  const [editing, setEditing] = useState<Exam | "new" | null>(null);
  const [name, setName] = useState("");
  const [at, setAt] = useState("");
  const [subjectId, setSubjectId] = useState<string | null>(null);

  const open = (e: Exam | "new") => {
    setEditing(e);
    setName(e === "new" ? "" : e.name);
    setAt(toLocalInput(e === "new" ? defaultAt() : e.at));
    setSubjectId(e === "new" ? null : e.subjectId);
  };
  const save = async () => {
    const n = name.trim();
    const t = new Date(at).getTime();
    if (!n || Number.isNaN(t)) return;
    if (editing === "new") await createExam({ name: n, at: t, subjectId });
    else if (editing) await updateExam(editing.id, { name: n, at: t, subjectId });
    setEditing(null);
  };
  const remove = async (e: Exam) => {
    await softDelete("exams", e.id);
    toast.info("已刪除考試", e.name);
  };

  return (
    <Popover onOpenChange={(o) => !o && setEditing(null)}>
      <PopoverTrigger asChild>
        <Button type="button" variant="secondary" size="sm" aria-label="考試倒數" className={cn("max-w-full bg-background/80 backdrop-blur-xl", className)}>
          <CalendarClock className="size-3.5 shrink-0" />
          {next ? (
            <span className="truncate">
              {next.name} <span className="text-muted-foreground">{formatCountdown(next.at, now)}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">考試倒數</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={10} className="flex w-80 flex-col gap-2 p-3">
        <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto">
          {exams.map((e) => (
            <li key={e.id} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 hover:bg-muted">
              <div className="min-w-0 flex-1">
                <p className={cn("truncate text-sm", e.at <= now && "text-muted-foreground line-through")}>{e.name}</p>
                <p className="text-xs text-muted-foreground">
                  {new Date(e.at).toLocaleString("zh-TW", { dateStyle: "medium", timeStyle: "short" })} ·{" "}
                  <span className={e.at > now ? "text-foreground" : undefined}>{formatCountdown(e.at, now)}</span>
                </p>
              </div>
              <IconButton icon={<Pencil className="size-3.5" />} label="編輯" onClick={() => open(e)} />
              <IconButton icon={<Trash2 className="size-3.5" />} label="刪除" onClick={() => void remove(e)} />
            </li>
          ))}
          {rows && exams.length === 0 && <li className="px-2 py-1 text-sm text-muted-foreground">還沒有考試。</li>}
        </ul>

        {editing ? (
          <form
            className="flex flex-col gap-2 border-t border-border pt-3"
            onSubmit={(ev) => {
              ev.preventDefault();
              void save();
            }}
          >
            <Input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：電路學期末"
              aria-label="考試名稱"
            />
            <Input
              type="datetime-local"
              value={at}
              onChange={(e) => setAt(e.target.value)}
              aria-label="考試時間"
            />
            <div className="flex items-center gap-1.5">
              <SubjectPicker value={subjectId} onChange={setSubjectId} />
              <div className="flex-1" />
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>
                取消
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={!name.trim() || Number.isNaN(new Date(at).getTime())}>
                儲存
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => open("new")} className="justify-start">
            <Plus className="size-4" /> 新增考試
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
