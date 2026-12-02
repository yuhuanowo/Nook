"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import { CalendarClock, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SubjectPicker } from "@/features/tasks/subjects";
import { createExam, getDb, restore, softDelete, updateExam } from "@/lib/db/local";
import type { Exam } from "@/lib/db/types";
import { cn } from "@/lib/utils";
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
    toast("已刪除考試", { description: e.name, action: { label: "復原", onClick: () => void restore("exams", e.id) } });
  };

  return (
    <Popover onOpenChange={(o) => !o && setEditing(null)}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label="考試倒數"
            className={cn(
              "inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-black/35 px-3 py-1.5 text-xs text-white/90 outline-none backdrop-blur-xl hover:bg-black/45 focus-visible:ring-2 focus-visible:ring-[#ffc27a]/60",
              className,
            )}
          />
        }
      >
        <CalendarClock className="size-3.5 shrink-0 text-[#ffc27a]" />
        {next ? (
          <span className="truncate">
            {next.name} <span className="text-[#ffc27a]">{formatCountdown(next.at, now)}</span>
          </span>
        ) : (
          <span className="text-white/60">新增考試倒數</span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 bg-black/70 text-white/90 ring-white/10 backdrop-blur-xl">
        <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto">
          {exams.map((e) => (
            <li key={e.id} className="flex items-center gap-1.5 rounded-lg bg-white/5 px-2 py-1.5">
              <div className="min-w-0 flex-1">
                <p className={cn("truncate text-sm", e.at <= now && "text-white/40 line-through")}>{e.name}</p>
                <p className="text-[11px] text-white/50">
                  {new Date(e.at).toLocaleString("zh-TW", { dateStyle: "medium", timeStyle: "short" })} ·{" "}
                  <span className={e.at > now ? "text-[#ffc27a]" : undefined}>{formatCountdown(e.at, now)}</span>
                </p>
              </div>
              <Button variant="ghost" size="icon-xs" aria-label="編輯" onClick={() => open(e)} className="text-white/55 hover:bg-white/10 hover:text-white">
                <Pencil />
              </Button>
              <Button variant="ghost" size="icon-xs" aria-label="刪除" onClick={() => void remove(e)} className="text-white/55 hover:bg-white/10 hover:text-white">
                <Trash2 />
              </Button>
            </li>
          ))}
          {rows && exams.length === 0 && <li className="text-xs text-white/50">還沒有考試，新增一個目標日期。</li>}
        </ul>

        {editing ? (
          <form
            className="flex flex-col gap-1.5 border-t border-white/10 pt-2"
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
              className="h-8 border-white/10 bg-white/5 text-sm text-white placeholder:text-white/40"
            />
            <Input
              type="datetime-local"
              value={at}
              onChange={(e) => setAt(e.target.value)}
              aria-label="考試時間"
              className="h-8 border-white/10 bg-white/5 text-sm text-white [color-scheme:dark]"
            />
            <div className="flex items-center gap-1.5">
              <SubjectPicker value={subjectId} onChange={setSubjectId} />
              <div className="flex-1" />
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)} className="text-white/60 hover:bg-white/10 hover:text-white">
                <X /> 取消
              </Button>
              <Button type="submit" size="sm" disabled={!name.trim() || Number.isNaN(new Date(at).getTime())} className="bg-[#ffc27a] text-black hover:bg-[#ffc27a]/80">
                儲存
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => open("new")} className="justify-start border-t border-white/10 text-[#ffc27a] hover:bg-white/10 hover:text-[#ffc27a]">
            <Plus /> 新增考試
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
