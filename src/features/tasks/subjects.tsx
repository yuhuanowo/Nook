"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Archive, ArchiveRestore, Palette, Plus } from "lucide-react";
import { Button, Combobox, IconButton, Input, Popover, PopoverContent, PopoverTrigger, cn } from "@yuhuanowo/yunui";
import { getDb, createSubject, updateSubject } from "@/lib/db/local";
import { useTranslations } from "next-intl";
import type { Subject } from "@/lib/db/types";

export const PALETTE = ["#ff8f73", "#ffc27a", "#8fd3b0", "#7fb8e6", "#b9a2e8", "#f2a0c4", "#d6d67a"];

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

function SubjectRow({ s }: { s: Subject }) {
  const tt = useTranslations("tasks.subjects");
  const [name, setName] = useState(s.name);
  const commit = () => {
    const n = name.trim();
    if (!n) return setName(s.name);
    if (n !== s.name) void updateSubject(s.id, { name: n });
  };
  return (
    <li className={cn("flex items-center gap-1.5", s.archived && "opacity-50")}>
      <label className="relative size-6 shrink-0 cursor-pointer overflow-hidden rounded-full ring-1 ring-border focus-within:ring-2 focus-within:ring-ring" style={{ background: s.color }}>
        <span className="sr-only">{tt("colorOf", { name: s.name })}</span>
        <Input
          type="color"
          value={s.color}
          onChange={(e) => void updateSubject(s.id, { color: e.target.value })}
          className="absolute inset-0 size-full cursor-pointer rounded-none border-0 bg-transparent p-0 opacity-0"
        />
      </label>
      <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} aria-label={tt("name")} />
      <IconButton
        icon={s.archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
        label={s.archived ? tt("unarchive") : tt("archive")}
        onClick={() => void updateSubject(s.id, { archived: !s.archived })}
      />
    </li>
  );
}

/** Popover to add / rename / recolor / archive subjects. */
export function SubjectsManager() {
  const tt = useTranslations("tasks.subjects");
  const { all } = useSubjects();
  const [name, setName] = useState("");
  const add = () => {
    const n = name.trim();
    if (!n) return;
    void createSubject(n, PALETTE[all.length % PALETTE.length]);
    setName("");
  };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm">
          <Palette className="size-4" /> {tt("subject")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-3">
        <ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
          {all.map((s) => (
            <SubjectRow key={s.id} s={s} />
          ))}
          {all.length === 0 && <li className="text-xs text-muted-foreground">{tt("none")}</li>}
        </ul>
        <div className="flex gap-1.5 border-t border-border pt-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder={tt("newName")} aria-label={tt("newName")} />
          <IconButton icon={<Plus className="size-4" />} label={tt("add")} onClick={add} />
        </div>
      </PopoverContent>
    </Popover>
  );
}
