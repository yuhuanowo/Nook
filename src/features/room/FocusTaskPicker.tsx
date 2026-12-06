"use client";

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
import { useState } from "react";
import { useTimer } from "@/features/timer/store";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { useRoomUi } from "./store";

const NONE = "__none";

/** "What is this session for?" — pick one of today's open tasks; a finished focus counts toward it. */
export function FocusTaskPicker() {
  const [today] = useState(() => dayKey(Date.now()));
  const tasks = useLiveQuery(
    () => getDb().tasks.where("day").equals(today).toArray(),
    [today],
  );
  const taskId = useTimer((s) => s.taskId);
  const open = (tasks ?? [])
    .filter((t) => !t.deletedAt && !t.completedAt)
    .sort((a, b) => a.order - b.order);
  const current = open.find((t) => t.id === taskId);

  return (
    <Toolbar label="這段的任務">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <ToolbarItem
            label="這段要讀什麼"
            icon={<Target />}
            className="max-w-[min(70vw,18rem)] px-3"
          >
            <span className="truncate">
              {current ? current.title : "這段要讀什麼？"}
            </span>
            <ChevronDown className="!size-3.5 opacity-60" />
          </ToolbarItem>
        </DropdownMenuTrigger>
        {/* focus doesn't go back to this button on close: Space should start the timer, not reopen the menu */}
        <DropdownMenuContent align="center" className="w-72" onCloseAutoFocus={(e) => e.preventDefault()}>
          {open.length > 0 ? (
            <>
              <DropdownMenuLabel>今天的任務</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={current?.id ?? NONE}
                onValueChange={(v) => {
                  const t = open.find((x) => x.id === v);
                  useTimer
                    .getState()
                    .linkTask(t?.id, t?.subjectId ?? undefined);
                }}
              >
                {open.map((t) => (
                  <DropdownMenuRadioItem key={t.id} value={t.id}>
                    <span className="truncate">{t.title}</span>
                    <span className="ml-auto pl-3 text-xs text-muted-foreground tabular-nums">
                      {t.done}/{t.estimate}
                    </span>
                  </DropdownMenuRadioItem>
                ))}
                <DropdownMenuRadioItem value={NONE}>
                  不指定
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
            </>
          ) : (
            <DropdownMenuLabel className="font-normal text-muted-foreground">
              今天還沒有任務
            </DropdownMenuLabel>
          )}
          <DropdownMenuItem
            onSelect={() => useRoomUi.getState().openPanel("tasks")}
          >
            新增或管理任務
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </Toolbar>
  );
}
