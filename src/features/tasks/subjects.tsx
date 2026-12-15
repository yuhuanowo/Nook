"use client";

import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Combobox, cn } from "@yuhuanowo/yunui";
import { getDb, createSubject, updateSubject } from "@/lib/db/local";
import { useTranslations } from "next-intl";

const PALETTE = ["#ff8f73", "#ffc27a", "#8fd3b0", "#7fb8e6", "#b9a2e8", "#f2a0c4", "#d6d67a"];

/** All non-deleted subjects (including archived), ordered by creation. */
export function useSubjects() {
  const rows = useLiveQuery(() => getDb().subjects.toArray(), []);
  return useMemo(() => {
    const all = (rows ?? []).filter((s) => s.deletedAt == null).sort((a, b) => a.createdAt - b.createdAt);
    return {
      loading: rows === undefined,
      all,
      active: all.filter((s) => !s.archived),
      byId: new Map(all.map((s) => [s.id, s] as const)),
    };
  }, [rows]);
}

export function SubjectDot({ color, className }: { color?: string; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", !color && "bg-muted-foreground/40", className)} style={color ? { background: color } : undefined} />;
}

/** Subject field: pick one, or type a new name to create it (YunUI creatable Combobox). */
export function SubjectPicker({ value, onChange, className }: { value: string | null; onChange: (id: string | null) => void; className?: string }) {
  const tt = useTranslations("tasks.subjects");
  const { all, active, byId } = useSubjects();
  const cur = value ? byId.get(value) : undefined;
  const pick = async (name: string) => {
    const n = name.trim();
    if (!n) return onChange(null);
    const hit = all.find((x) => x.name === n);
    if (hit) {
      if (hit.archived) void updateSubject(hit.id, { archived: false });
      return onChange(hit.id);
    }
    const row = await createSubject(n.slice(0, 24), PALETTE[all.length % PALETTE.length]);
    onChange(row.id);
  };
  return (
    <Combobox
      options={active.map((x) => ({ value: x.name, label: x.name }))}
      value={cur?.name ?? ""}
      onChange={(v) => void pick(v)}
      placeholder={tt("subject")}
      creatableText={tt("createable", { value: "{value}" })}
      labels={{ clear: tt("clear"), toggle: tt("toggle") }}
      // phones type at 16 px (no iOS zoom): 7rem leaves room for "科目" beside the two buttons (6rem showed a stray glyph)
      className={cn("w-32 shrink-0 max-sm:w-28", className)}
    />
  );
}
