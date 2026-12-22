"use client";

import { Fragment, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Coffee, PenLine, Plus, Trash2 } from "lucide-react";
import { Badge, Button, IconButton, Input } from "@yuhuanowo/yunui";
import { SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { useRoomPrefs } from "@/features/room/store";
import { SubjectDot, SubjectPicker, useSubjects } from "@/features/tasks/subjects";
import { createSession, getDb, softDelete, updateSession } from "@/lib/db/local";
import { studyDay, studyDayStart, type FocusSession } from "@/lib/db/types";
import { DateField } from "@/lib/DateField";
import { addDays, daySummary, fmtMinutes } from "./aggregate";
import { fmtAway } from "./recorder";

const MIN = 60_000;
const hhmm = (t: number) => new Date(t).toTimeString().slice(0, 5);
/** "12/17 " — before a time from another day */
const md = (t: number) => `${new Date(t).getMonth() + 1}/${new Date(t).getDate()} `;

/** A "HH:MM" on a study day, as a moment: an hour before the day's turn is after midnight (01:30 → the next date). */
export function atOnDay(day: string, time: string, startHour: number): number {
  const [h, m] = time.split(":").map(Number);
  const base = new Date(studyDayStart(day));
  base.setHours(h, m, 0, 0);
  if (h < startHour) base.setDate(base.getDate() + 1);
  return base.getTime();
}

type Draft = { id: string | null; start: string; end: string; subjectId: string | null; note: string };

/**
 * One study day's record, like YPT's day view: when studying began and ended, the longest stretch, and each focus
 * stretch — which can be corrected or deleted, and a forgotten one added by hand (marked 補登, `manual`).
 */
export function DayRecords({ today, day: shown, onDay }: { today: string; /** the day shown, when the page picks it (a bar in the chart) */ day?: string; onDay?: (day: string) => void }) {
  const tt = useTranslations("stats.day");
  const ts = useTranslations("stats");
  const tr = useTranslations("room");
  const startHour = useRoomPrefs((s) => s.dayStartHour);
  const [own, setOwn] = useState(today);
  const day = shown ?? own;
  const setDay = (d: string) => (onDay ? onDay(d) : setOwn(d));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const { byId } = useSubjects();
  const from = studyDayStart(day) - 86_400_000;
  const rows = useLiveQuery(
    () =>
      getDb()
        .sessions.where("startedAt")
        .between(from, from + 3 * 86_400_000)
        .toArray(),
    [from],
  );
  const sum = useMemo(() => daySummary((rows ?? []).filter((s) => s.deletedAt == null) as FocusSession[], day), [rows, day]);

  const edit = (s: FocusSession) => {
    setError(null);
    setDraft({ id: s.id, start: hhmm(s.startedAt), end: hhmm(s.endedAt), subjectId: s.subjectId, note: s.note });
  };
  const save = async () => {
    if (!draft) return;
    const old = draft.id ? (rows ?? []).find((s) => s.id === draft.id) : undefined;
    // the times as shown, left alone: only the subject or the note changed, and what the timer measured stands
    // (its seconds and pauses, and a focus that runs over the day's turn, which reads as ending before it starts)
    if (old && hhmm(old.startedAt) === draft.start && hhmm(old.endedAt) === draft.end) {
      await updateSession(old.id, { subjectId: draft.subjectId, note: draft.note.trim() });
      return setDraft(null);
    }
    const startedAt = atOnDay(day, draft.start, startHour);
    let endedAt = atOnDay(day, draft.end, startHour);
    if (endedAt <= startedAt) return setError(tt("errors.order"));
    if (endedAt - startedAt > 12 * 3_600_000) return setError(tt("errors.long"));
    if (endedAt > Date.now()) endedAt = Date.now();
    if (endedAt <= startedAt) return setError(tt("errors.future"));
    if (draft.id) {
      // retimed by hand: the span is what counts (pauses aren't known), and it is no longer what the timer measured
      await updateSession(draft.id, {
        subjectId: draft.subjectId,
        note: draft.note.trim(),
        startedAt,
        endedAt,
        durationMs: endedAt - startedAt,
        manual: true,
      });
    } else
      await createSession({
        phase: "focus",
        startedAt,
        endedAt,
        durationMs: endedAt - startedAt,
        pomodoro: false,
        manual: true,
        taskId: null,
        subjectId: draft.subjectId,
        roomId: null,
        note: draft.note.trim(),
      });
    setDraft(null);
  };

  const isToday = day === today;
  return (
    <SettingsGroup
      title={tt("title")}
      action={
        <span className="flex items-center gap-1">
          <IconButton label={tt("prev")} icon={<ChevronLeft />} onClick={() => setDay(addDays(day, -1))} />
          <DateField size="sm" aria-label={tt("pick")} value={day} onChange={(d) => d && d <= today && setDay(d)} className="w-40" />
          <IconButton label={tt("next")} icon={<ChevronRight />} disabled={isToday} onClick={() => setDay(addDays(day, 1))} />
          {!isToday && (
            <Button size="sm" variant="ghost" onClick={() => setDay(today)}>
              {tt("today")}
            </Button>
          )}
        </span>
      }
    >
      <dl className="grid grid-cols-5 gap-2 py-3 text-center max-sm:grid-cols-3">
        {[
          [tt("total"), fmtMinutes(sum.minutes)],
          [tt("first"), sum.first ? `${studyDay(sum.first) !== day ? md(sum.first) : ""}${hhmm(sum.first)}` : "—"],
          [tt("last"), sum.last ? `${studyDay(sum.last) !== day ? md(sum.last) : ""}${hhmm(sum.last)}` : "—"],
          [tt("longest"), sum.longest ? fmtMinutes(sum.longest) : "—"],
          [tt("breaks"), sum.breaks.length ? fmtMinutes(sum.breaks.reduce((n, b) => n + b.minutes, 0)) : "—"],
        ].map(([k, v]) => (
          <div key={k} className="@container rounded-xl bg-foreground/5 px-2 py-2">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            {/* one line: the size follows the tile, so "2 小時 55 分" fits a narrow one instead of wrapping */}
            <dd className="text-[min(1rem,13cqi)] font-semibold whitespace-nowrap tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <ul className="flex flex-col divide-y divide-border" aria-label={tt("listAria", { day })}>
        {sum.stretches.length === 0 && <li className="py-3 text-sm text-muted-foreground">{tt("empty")}</li>}
        {sum.stretches.map(({ s, minutes }) => {
          const subject = s.subjectId ? byId.get(s.subjectId) : undefined;
          // the rest that ended when this one began (between two records, a lighter row)
          const rest = sum.breaks.find((b) => b.to === Math.min(s.startedAt, s.endedAt - s.durationMs));
          return (
            <Fragment key={s.id}>
              {rest && (
                <li className="flex items-center gap-3 py-1.5 text-xs text-muted-foreground" aria-label={tt("breakAria", { from: hhmm(rest.from), to: hhmm(rest.to), dur: fmtMinutes(rest.minutes) })}>
                  <span className="min-w-28 shrink-0 whitespace-nowrap tabular-nums">
                    {hhmm(rest.from)}–{hhmm(rest.to)}
                  </span>
                  <Coffee className="size-3.5" aria-hidden />
                  <span>{tt("break", { dur: fmtMinutes(rest.minutes) })}</span>
                </li>
              )}
              <li className="flex items-center gap-3 py-2 text-sm">
                <span className="min-w-28 shrink-0 whitespace-nowrap tabular-nums text-muted-foreground">
                  {/* begun on an earlier day (paused overnight, before the split on resume existed): say which */}
                  {studyDay(s.startedAt) !== day && md(s.startedAt)}
                  {hhmm(s.startedAt)}–{studyDay(s.endedAt) !== day && md(s.endedAt)}
                  {hhmm(s.endedAt)}
                </span>
                <span className="min-w-16 shrink-0 whitespace-nowrap tabular-nums">{fmtMinutes(minutes)}</span>
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  {subject && <SubjectDot color={subject.color} />}
                  <span className="truncate">{subject?.name ?? (s.note || tt("noSubject"))}</span>
                  {s.pomodoro !== false && <Badge variant="secondary">{tt("pomodoro")}</Badge>}
                  {s.manual && <Badge variant="outline">{tt("manual")}</Badge>}
                  {s.rating === 1 && <Badge variant="outline">{tr("celebrate.rating.1")}</Badge>}
                  {s.rating === 3 && <Badge variant="secondary">{tr("celebrate.rating.3")}</Badge>}
                  {!!s.leaves && (
                    <Badge variant="outline" title={ts("away.summary", { n: s.leaves, dur: fmtAway(s.awayMs ?? 0) })}>
                      {ts("away.badge", { n: s.leaves })}
                    </Badge>
                  )}
                </span>
                {confirm === s.id ? (
                  <span className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        void softDelete("sessions", s.id);
                        setConfirm(null);
                      }}
                    >
                      {tt("delete")}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                      {tt("keep")}
                    </Button>
                  </span>
                ) : (
                  <span className="flex items-center">
                    <IconButton label={tt("editNamed", { time: hhmm(s.startedAt) })} icon={<PenLine />} onClick={() => edit(s as FocusSession)} />
                    <IconButton label={tt("deleteNamed", { time: hhmm(s.startedAt) })} icon={<Trash2 />} onClick={() => setConfirm(s.id ?? null)} />
                  </span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ul>
      {draft ? (
        <form
          className="flex flex-col gap-2 border-t border-border py-3"
          aria-label={draft.id ? tt("editForm") : tt("addForm")}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Input type="time" required value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} aria-label={tt("start")} className="w-32 tabular-nums" />
            <span className="text-muted-foreground">–</span>
            <Input type="time" required value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} aria-label={tt("end")} className="w-32 tabular-nums" />
            <SubjectPicker value={draft.subjectId} onChange={(id) => setDraft({ ...draft, subjectId: id })} />
          </div>
          <Input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder={tt("notePlaceholder")} aria-label={tt("note")} maxLength={200} />
          {error && <p className="text-sm text-danger">{error}</p>}
          <p className="text-xs text-muted-foreground">{tt("manualHint")}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
              {tt("cancel")}
            </Button>
            <Button type="submit" size="sm">
              {tt("save")}
            </Button>
          </div>
        </form>
      ) : (
        <div className="py-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setError(null);
              const end = isToday ? hhmm(Date.now()) : "21:00";
              setDraft({ id: null, start: hhmm(atOnDay(day, end, startHour) - 30 * MIN), end, subjectId: null, note: "" });
            }}
          >
            <Plus className="size-4" />
            {tt("add")}
          </Button>
        </div>
      )}
    </SettingsGroup>
  );
}
