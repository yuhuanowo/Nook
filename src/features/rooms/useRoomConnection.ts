"use client";

import { toast } from "@yuhuanowo/yunui";
import { tr } from "@/i18n/translator";

import { useEffect } from "react";
import { useBridge } from "@/engines/bridge/store";
import { useRoomPrefs } from "@/features/room/store";
import { useTimer } from "@/features/timer/store";
import type { RoomEvent } from "@/lib/rooms/protocol";
import { uuid } from "@/lib/uuid";
import { clientId, sendRoom, useRoomLive } from "./store";
import { followRoomScene, sceneForJoin, shareScene } from "./scene-share";

/**
 * Join `code`: SSE down, POST up. Mirrors the shared timer into the local
 * timer store (which then disables its own controls), shares the scene, and
 * heartbeats this member's state every 15 s.
 */
export function useRoomConnection(code: string | null) {
  useEffect(() => {
    if (!code) return;
    const live = useRoomLive.getState();
    live.set({ code, room: null, me: null, connected: false });
    const id = clientId();
    const session = uuid().replace(/-/g, "").slice(0, 20);
    let focusedMs = 0;
    let lastTick = Date.now();
    let applyingRemoteScene = false;
    let lastRoomScene: string | null = null;
    let toldAboutScene = false;

    // one join at a time: snapshots keep arriving while the answer (our handle) is on its way
    let joining: Promise<void> | null = null;
    const join = () =>
      (joining ??= fetch(`/api/rooms/${code}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "join", id, session, name: useRoomPrefs.getState().name, sceneId: sceneForJoin(useBridge.getState().sceneId), minutes: useTimer.getState().minutes }),
      })
        .then((r) => r.json() as Promise<{ handle?: string }>)
        .then((j) => void (j.handle && useRoomLive.getState().set({ me: j.handle })))
        .catch(() => {})
        .finally(() => void (joining = null)));

    const es = new EventSource(`/api/rooms/${code}`);
    es.onopen = () => {
      useRoomLive.getState().set({ connected: true });
      void join();
    };
    es.onerror = () => useRoomLive.getState().set({ connected: false });
    es.onmessage = (m) => {
      const e = JSON.parse(m.data) as RoomEvent;
      if (e.type === "closed") {
        // the site's admin closed this room: stop listening and go back to your own room
        es.close();
        useTimer.getState().syncTo(null);
        toast.info(tr("social")("roomClosed"), tr("social")("backOwn"));
        // a full load on purpose: it drops the closed room's state and connections with the page
        window.location.replace("/");
        return;
      }
      if (e.type === "cheer") {
        if (e.from !== useRoomLive.getState().me) useRoomLive.getState().set({ cheers: { n: (useRoomLive.getState().cheers?.n ?? 0) + 1, name: e.name } });
        return;
      }
      if (e.type !== "snapshot") return;
      const room = e.room;
      const skew = room.serverNow - Date.now();
      useRoomLive.getState().set({ room, skew });
      // a sweep may have dropped us (sleeping laptop); rejoin
      const me = useRoomLive.getState().me;
      if (!me || !room.members.some((x) => x.id === me)) void join();
      const t = room.timer;
      useTimer.getState().syncTo({
        roomId: code,
        phase: t.phase,
        endsAt: t.status === "running" && t.endsAt ? t.endsAt - skew : null,
        remainingMs: t.remainingMs,
      });
      // follow the room's place when the host changes it (or when we first arrive)
      if (room.sceneId !== lastRoomScene) {
        lastRoomScene = room.sceneId;
        if (followRoomScene(room.sceneId, useBridge.getState().sceneId)) {
          applyingRemoteScene = true;
          useBridge.getState().setScene(room.sceneId);
          applyingRemoteScene = false;
        }
      }
    };

    // the host's scene choice becomes the room's; a member's only changes their own screen
    const offScene = useBridge.subscribe((s, prev) => {
      if (s.sceneId === prev.sceneId || applyingRemoteScene) return;
      const room = useRoomLive.getState().room;
      if (!room || room.sceneId === s.sceneId || !shareScene(s.sceneId)) return;
      if (room.hostId === useRoomLive.getState().me) void sendRoom({ type: "scene", sceneId: s.sceneId });
      else if (!toldAboutScene) {
        toldAboutScene = true;
        toast.info(tr("social")("onlyYourView"), tr("social")("sceneByHost"));
      }
    });
    const offName = useRoomPrefs.subscribe((s, prev) => {
      if (s.name !== prev.name && s.name.trim()) void sendRoom({ type: "rename", name: s.name.trim().slice(0, 24) });
    });

    const stateNow = () => {
      const t = useTimer.getState();
      return t.status !== "running" ? "idle" : t.phase === "focus" ? "focus" : "break";
    };
    const beat = window.setInterval(() => {
      const now = Date.now();
      if (stateNow() === "focus") focusedMs += now - lastTick;
      lastTick = now;
      void sendRoom({ type: "heartbeat", state: stateNow(), focusedMs: Math.round(focusedMs) });
    }, 15_000);
    // tell the room right away when I start or stop
    const offTimer = useTimer.subscribe((s, prev) => {
      if (s.status !== prev.status || s.phase !== prev.phase) {
        const now = Date.now();
        if (prev.status === "running" && prev.phase === "focus") focusedMs += now - lastTick;
        lastTick = now;
        void sendRoom({ type: "heartbeat", state: stateNow(), focusedMs: Math.round(focusedMs) });
      }
    });

    const leave = () => navigator.sendBeacon?.(`/api/rooms/${code}`, new Blob([JSON.stringify({ type: "leave", id, session })], { type: "application/json" }));
    window.addEventListener("pagehide", leave);

    return () => {
      es.close();
      window.clearInterval(beat);
      offScene();
      offName();
      offTimer();
      window.removeEventListener("pagehide", leave);
      leave();
      useTimer.getState().syncTo(null);
      useRoomLive.getState().set({ code: null, room: null, connected: false });
    };
  }, [code]);
}
