"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { CalendarClock, Pencil, Plus, Trash2 } from "lucide-react";
import { Button, IconButton, Input, Popover, PopoverContent, PopoverTrigger, ToolbarItem, cn, toast } from "@yuhuanowo/yunui";
import { SubjectPicker } from "@/features/tasks/subjects";
import { createExam, getDb, softDelete, updateExam } from "@/lib/db/local";
import type { Exam } from "@/lib/db/types";
import { formatCountdown, toLocalInput } from "./countdown";
import { DateField } from "@/lib/DateField";
import { useFormatter, useTranslations } from "next-intl";

/**
 * Start adding an exam from anywhere (a widget's 加考試): the exam list opens on a new entry.
 * The room's pill handles it; 氛圍 has no pill, so the clock page comes up and its pill does.
 */
export function newExam() {
  const ask = () => window.dispatchEvent(new Event("nook:new-exam", { cancelable: true }));
  if (ask()) {
    void import("@/features/room/store").then(({ useRoomPrefs }) => {
      useRoomPrefs.getState().set({ mode: "home" });
      window.setTimeout(ask, 250);
    });
  }
}

/** The time, updated as each minute turns (the countdown reads in minutes: a 30 s tick lagged it,
 *  "還有 10 天" for an exam 9 days 23 h 59 min away, "已結束" half a minute late). */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let id = 0;
    const tick = () => {
      setNow(Date.now());
      id = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 5);
    };
    id = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 5);
    return () => window.clearTimeout(id);
  }, []);
  return now;
}

const defaultAt = () => {
  const d = new Date(Date.now() + 7 * 86_400_000);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
};

/** Compact pill showing the nearest upcoming exam; click opens the manage list. */
export function ExamCountdown({ className }: { className?: string }) {
  const tt = useTranslations("exams");
  const format = useFormatter();
  const now = useNow();
  const rows = useLiveQuery(() => getDb().exams.toArray(), []);
  const exams = useMemo(() => (rows ?? []).filter((e) => e.deletedAt == null).sort((a, b) => a.at - b.at), [rows]);
  const next = exams.find((e) => e.at > now);

  const [editing, setEditing] = useState<Exam | "new" | null>(null);
  const [shown, setShown] = useState(false);
  const [name, setName] = useState("");
  const [at, setAt] = useState("");
  const [subjectId, setSubjectId] = useState<string | null>(null);

  const open = (e: Exam | "new") => {
    setEditing(e);
    setName(e === "new" ? "" : e.name);
    setAt(toLocalInput(e === "new" ? defaultAt() : e.at));
    setSubjectId(e === "new" ? null : e.subjectId);
  };
  // a widget asked to add one: the first pill that hears it opens on a new entry
  useEffect(() => {
    const on = (e: Event) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      setShown(true);
      open("new");
    };
    window.addEventListener("nook:new-exam", on);
    return () => window.removeEventListener("nook:new-exam", on);
  }, []);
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
    toast.info(tt("deleted"), e.name);
  };

  return (
    <Popover
      open={shown}
      onOpenChange={(o) => {
        setShown(o);
        if (!o) setEditing(null);
      }}
    >
      <PopoverTrigger asChild>
        <ToolbarItem label={next ? tt("pillLabel", { name: next.name, left: formatCountdown(next.at, now) }) : tt("title")} icon={<CalendarClock />} className={cn("max-w-full", className)}>
          {next ? (
            <span className="truncate">
              {next.name} <span className="text-muted-foreground">{formatCountdown(next.at, now)}</span>
            </span>
          ) : (
            <span>{tt("title")}</span>
          )}
        </ToolbarItem>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={10} className="flex w-80 flex-col gap-2 p-3">
        <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto">
          {exams.map((e) => (
            <li key={e.id} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 hover:bg-muted">
              <div className="min-w-0 flex-1">
                <p className={cn("truncate text-sm", e.at <= now && "text-muted-foreground line-through")}>{e.name}</p>
                <p className="text-xs text-muted-foreground">
                  {format.dateTime(new Date(e.at), { dateStyle: "medium", timeStyle: "short" })}
                  {tt("sep")}
                  <span className={e.at > now ? "text-foreground" : undefined}>{formatCountdown(e.at, now)}</span>
                </p>
              </div>
              <IconButton icon={<Pencil className="size-3.5" />} label={tt("edit")} onClick={() => open(e)} />
              <IconButton icon={<Trash2 className="size-3.5" />} label={tt("delete")} onClick={() => void remove(e)} />
            </li>
          ))}
          {rows && exams.length === 0 && <li className="px-2 py-1 text-sm text-muted-foreground">{tt("none")}</li>}
        </ul>

        {editing ? (
          <form
            className="flex flex-col gap-2 border-t border-border pt-3"
            onSubmit={(ev) => {
              ev.preventDefault();
              void save();
            }}
          >
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={tt("placeholder")} aria-label={tt("name")} />
            {/* YunUI's date picker and a time field (the browser's datetime-local ignored the theme) */}
            <div className="flex gap-2">
              <DateField size="sm" aria-label={tt("date")} value={at.slice(0, 10)} onChange={(d) => d && setAt(`${d}T${at.slice(11, 16) || "09:00"}`)} className="min-w-0 flex-1" />
              <Input
                type="time"
                step={300}
                value={at.slice(11, 16)}
                onChange={(e) => e.target.value && setAt(`${at.slice(0, 10)}T${e.target.value}`)}
                aria-label={tt("time")}
                className="h-8 w-28 text-sm"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <SubjectPicker value={subjectId} onChange={setSubjectId} />
              <div className="flex-1" />
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>
                {tt("cancel")}
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={!name.trim() || Number.isNaN(new Date(at).getTime())}>
                {tt("save")}
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => open("new")} className="justify-start">
            <Plus className="size-4" /> {tt("add")}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
