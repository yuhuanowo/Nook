"use client";

import { toast } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import { getSpriteScene } from "@/engines/scene/sprite/scenes";
import { applyMix } from "@/features/mixer/actions";
import { useRoomPrefs } from "@/features/room/store";
import { timer } from "@/features/rooms/timer";
import { useTimer } from "@/features/timer/store";
import { ClientAction } from "@/lib/agent/protocol";
import { createTask, getDb, setTaskCompleted } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";

/** Run one companion action on this page. Returns a short line for the chat log. */
export async function runAction(raw: unknown): Promise<string | null> {
  const parsed = ClientAction.safeParse(raw);
  if (!parsed.success) return null;
  const a = parsed.data;
  switch (a.type) {
    case "add_tasks": {
      const day = dayKey(Date.now());
      for (const t of a.tasks) await createTask({ title: t.title, day, estimate: t.estimate });
      return `加了 ${a.tasks.length} 項任務`;
    }
    case "complete_task": {
      const want = a.title.trim().toLowerCase();
      const rows = await getDb().tasks.where("day").equals(dayKey(Date.now())).toArray();
      const hit = rows.find((t) => !t.deletedAt && !t.completedAt && t.title.toLowerCase().includes(want)) ?? rows.find((t) => !t.deletedAt && want.includes(t.title.toLowerCase()));
      if (!hit) return `找不到「${a.title}」`;
      await setTaskCompleted(hit.id, true);
      return `勾掉「${hit.title}」`;
    }
    case "start_focus": {
      const t = useTimer.getState();
      if (a.minutes && !t.roomId) t.configure({ minutes: { ...t.minutes, focus: a.minutes } });
      if (t.phase !== "focus" && !t.roomId) t.setPhase("focus");
      useRoomPrefs.getState().set({ mode: "focus" });
      if (useTimer.getState().status !== "running") timer.start();
      return "開始專注";
    }
    case "set_soundscape":
      applyMix(a.sounds);
      return "換了音景";
    case "set_scene":
      useBridge.getState().setScene(a.sceneId);
      toast.info(`換到「${getSpriteScene(a.sceneId).name}」`);
      return `換到${getSpriteScene(a.sceneId).name}`;
  }
}
