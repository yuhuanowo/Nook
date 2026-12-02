"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut,
} from "@/components/ui/command";
import { Command as CommandRoot } from "@/components/ui/command";
import { useUi } from "../store";
import { listCommands, onUnmatchedQuery } from "./registry";

export function CommandPalette() {
  const open = useUi((s) => s.paletteOpen);
  const setOpen = useUi((s) => s.setPalette);
  const [query, setQuery] = useState("");
  const close = () => {
    setOpen(false);
    setQuery("");
  };

  const groups = new Map<string, ReturnType<typeof listCommands>>();
  for (const c of listCommands()) {
    const g = c.group ?? "其他";
    groups.set(g, [...(groups.get(g) ?? []), c]);
  }
  const q = query.trim();

  return (
    <CommandDialog
      open={open}
      onOpenChange={(v) => (v ? setOpen(true) : close())}
      title="指令面板"
      description="輸入指令名稱，或直接問 Nook"
    >
      <CommandRoot loop>
        <CommandInput value={query} onValueChange={setQuery} placeholder="輸入指令，例如「雨」「開始」…" aria-label="搜尋指令" />
        <CommandList>
          <CommandEmpty>找不到符合的指令</CommandEmpty>
          {[...groups.entries()].map(([g, cmds]) => (
            <CommandGroup key={g} heading={g}>
              {cmds.map((c) => (
                <CommandItem
                  key={c.id}
                  value={`${c.title} ${c.id}`}
                  keywords={c.keywords}
                  className="min-h-10"
                  onSelect={() => {
                    close();
                    c.run();
                  }}
                >
                  {c.icon && <c.icon />}
                  {c.title}
                  {c.shortcut && <CommandShortcut>{c.shortcut}</CommandShortcut>}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          {q && (
            <CommandGroup heading="Nook 夥伴">
              <CommandItem
                forceMount
                value={`__ask__ ${q}`}
                className="min-h-10"
                onSelect={() => {
                  close();
                  onUnmatchedQuery(q);
                }}
              >
                <Sparkles />
                問 Nook：{q}
              </CommandItem>
            </CommandGroup>
          )}
        </CommandList>
      </CommandRoot>
    </CommandDialog>
  );
}
