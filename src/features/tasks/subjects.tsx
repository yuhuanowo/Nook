"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Archive, ArchiveRestore, Check, Palette, Plus } from "lucide-react";
import { Button, IconButton, Input, Popover, PopoverContent, PopoverTrigger, cn } from "@yuhuanowo/yunui";
import { PANEL } from "@/features/room/ui";
import { getDb, createSubject, updateSubject } from "@/lib/db/local";
import type { Subject } from "@/lib/db/types";

export const GLASS_POPOVER = `${PANEL} w-72 p-3 text-white/90`;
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
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2 shrink-0 rounded-full", !color && "bg-white/30", className)}
      style={color ? { background: color } : undefined}
    />
  );
}

/** Chip showing the subject; opens a list to choose another one. */
export function SubjectPicker({
  value,
  onChange,
  className,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  className?: string;
}) {
  const { active, byId } = useSubjects();
  const cur = value ? byId.get(value) : undefined;
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label="選擇科目"
          className={cn(
            "inline-flex h-5 min-w-0 max-w-24 font-normal items-center gap-1 rounded-full border border-white/10 bg-white/5 px-1.5 text-[11px] text-white/70 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[#ffc27a]/60",
            className,
          )}
        >
          <SubjectDot color={cur?.color} />
          <span className="truncate">{cur?.name ?? "無科目"}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className={cn(GLASS_POPOVER, "flex w-44 flex-col gap-0.5 p-1")}>
        {[{ id: null as string | null, name: "無科目", color: undefined as string | undefined }, ...active].map((s) => (
          <Button
            key={s.id ?? "none"}
            type="button"
            variant="ghost"
            onClick={() => {
              onChange(s.id);
              setOpen(false);
            }}
            className="flex h-auto w-full items-center justify-start gap-2 rounded-md px-2 py-1.5 text-left text-xs font-normal outline-none hover:bg-white/10 focus-visible:bg-white/10"
          >
            <SubjectDot color={s.color} />
            <span className="flex-1 truncate">{s.name}</span>
            {s.id === value && <Check className="size-3 text-[#ffc27a]" />}
          </Button>
        ))}
        {active.length === 0 && <p className="px-2 py-1 text-[11px] text-white/50">尚無科目，請先到「科目」新增</p>}
      </PopoverContent>
    </Popover>
  );
}

function SubjectRow({ s }: { s: Subject }) {
  const [name, setName] = useState(s.name);
  const commit = () => {
    const n = name.trim();
    if (!n) return setName(s.name);
    if (n !== s.name) void updateSubject(s.id, { name: n });
  };
  return (
    <li className={cn("flex items-center gap-1.5", s.archived && "opacity-50")}>
      <label className="relative size-6 shrink-0 cursor-pointer overflow-hidden rounded-full ring-1 ring-white/20 focus-within:ring-2 focus-within:ring-[#ffc27a]/70" style={{ background: s.color }}>
        <span className="sr-only">更換 {s.name} 的顏色</span>
        <Input
          type="color"
          value={s.color}
          onChange={(e) => void updateSubject(s.id, { color: e.target.value })}
          className="absolute inset-0 size-full cursor-pointer rounded-none border-0 bg-transparent p-0 opacity-0"
        />
      </label>
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-label="科目名稱"
        className="h-7 border-white/10 bg-white/5 text-xs text-white"
      />
      <IconButton
        icon={s.archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
        label={s.archived ? "取消封存" : "封存"}
        onClick={() => void updateSubject(s.id, { archived: !s.archived })}
        className="text-white/60 hover:bg-white/10 hover:text-white"
      />
    </li>
  );
}

/** Popover to add / rename / recolor / archive subjects. */
export function SubjectsManager() {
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
        <Button variant="ghost" size="sm" className="text-white/60 hover:bg-white/10 hover:text-white">
          <Palette className="size-4" /> 科目
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className={GLASS_POPOVER}>
        <ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
          {all.map((s) => (
            <SubjectRow key={s.id} s={s} />
          ))}
          {all.length === 0 && <li className="text-xs text-white/50">還沒有科目，新增第一個吧。</li>}
        </ul>
        <div className="flex gap-1.5 border-t border-white/10 pt-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            placeholder="新科目名稱"
            aria-label="新科目名稱"
            className="h-7 border-white/10 bg-white/5 text-xs text-white placeholder:text-white/40"
          />
          <IconButton icon={<Plus className="size-4" />} label="新增科目" onClick={add} className="bg-[#ffc27a] text-black hover:bg-[#ffc27a]/80" />
        </div>
      </PopoverContent>
    </Popover>
  );
}
