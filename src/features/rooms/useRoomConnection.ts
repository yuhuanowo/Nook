"use client";

import { toast } from "@yuhuanowo/yunui";
import { tr } from "@/i18n/translator";

import { useEffect } from "react";
import { useBridge } from "@/engines/bridge/store";
import { useRoomPrefs } from "@/features/room/store";
import { focusedMs, useTimer } from "@/features/timer/store";
import { todayFocusMinutes } from "@/features/stats/today";
import { getDb } from "@/lib/db/local";
import type { RoomEvent, RoomSnapshot } from "@/lib/rooms/protocol";
import { uuid } from "@/lib/uuid";
import { clientId, sendRoom, useRoomLive } from "./store";
import { followRoomScene, sceneForJoin, shareScene } from "./scene-share";
import { followOwnGroup } from "./group";

/**
 * Join `code`: SSE down, POST up. Everyone keeps their own timer (YPT); this tells the room what it is doing (state,
 * since when, the subject if shared, today's total) on every change and every 15 s, and shares the scene.
 */
export function useRoomConnection(code: string | null) {
  useEffect(() => {
    if (!code) return;
    const live = useRoomLive.getState();
    live.set({ code, room: null, me: null, connected: false });
    const id = clientId();
    const session = uuid().replace(/-/g, "").slice(0, 20);
    // what is recorded here says which room it was studied in
    useTimer.getState().setRoom(code);
    let applyingRemoteScene = false;
    /** the group this page has already been invited to */
    let invited: string | null = null;
    /**
     * A group focus: mine starts when the room confirms it; someone else's is an invitation, once per group (also for
     * whoever arrives or reloads while it runs). Looked at on every snapshot and once more when our join is answered.
     */
    const checkGroup = (room: RoomSnapshot | null) => {
      const { me } = useRoomLive.getState();
      const g = room?.group;
      if (!room || !g || !me) return;
      followOwnGroup(g, me);
      if (g.by !== me && !g.joined.includes(me) && invited !== g.id && g.endsAt - room.serverNow > 30_000) {
        invited = g.id;
        useRoomLive.getState().set({ invite: g });
      }
    };
    let lastRoomScene: string | null = null;
    let toldAboutScene = false;

    // one join at a time: snapshots keep arriving while the answer (our handle) is on its way
    let joining: Promise<void> | null = null;
    // refused (the room is full, too many at once): every snapshot asked again, and a class behind one address used
    // up everybody's joins. Say it once and leave some time between tries.
    let refusedUntil = 0;
    let toldFull = false;
    const join = (): Promise<void> => {
      if (Date.now() < refusedUntil) return Promise.resolve();
      return (joining ??= fetch(`/api/rooms/${code}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "join", id, session, name: useRoomPrefs.getState().name, sceneId: sceneForJoin(useBridge.getState().sceneId) }),
      })
        .then((r) => r.json() as Promise<{ handle?: string; error?: string }>)
        .then((j) => {
          if (!j.handle) {
            refusedUntil = Date.now() + 10_000 + Math.random() * 10_000;
            if (j.error === "room-full" && !toldFull) {
              toldFull = true;
              toast.info(tr("social")("roomFull"));
            }
            return;
          }
          useRoomLive.getState().set({ me: j.handle });
          // the snapshot of our own join can come before this answer: look at the room again now that we know who we are
          checkGroup(useRoomLive.getState().room);
        })
        .catch(() => {})
        .finally(() => void (joining = null)));
    };

    let es: EventSource;
    let reopen = 0;
    let tries = 0;
    const listen = () => {
      es = new EventSource(`/api/rooms/${code}`);
      es.onopen = () => {
        tries = 0;
        useRoomLive.getState().set({ connected: true });
        // in, then say at once what my timer is doing (not 15 s later)
        void join().then(() => void beat());
      };
      es.onerror = () => {
        useRoomLive.getState().set({ connected: false });
        // a dropped stream comes back by itself; an error answer (502 while the server restarts, 429) ends it for good
        // as far as the browser is concerned, so open a new one: after 2 s, then longer, not everybody at once
        if (es.readyState !== EventSource.CLOSED) return;
        window.clearTimeout(reopen);
        reopen = window.setTimeout(listen, Math.min(30_000, 2_000 * 2 ** tries++) * (0.75 + Math.random() / 2));
      };
      es.onmessage = onMessage;
    };
    const onMessage = (m: MessageEvent<string>) => {
      const e = JSON.parse(m.data) as RoomEvent;
      if (e.type === "closed") {
        // the site's admin closed this room: stop listening and go back to your own room
        es.close();
        useTimer.getState().setRoom(null);
        toast.info(tr("social")("roomClosed"), tr("social")("backOwn"));
        // a full load on purpose: it drops the closed room's state and connections with the page
        window.location.replace("/");
        return;
      }
      if (e.type === "cheer") {
        if (e.from !== useRoomLive.getState().me) useRoomLive.getState().set({ cheers: { n: (useRoomLive.getState().cheers?.n ?? 0) + 1, name: e.name } });
        return;
      }
      if (e.type === "react") {
        const live = useRoomLive.getState();
        if (e.to === live.me) live.set({ reaction: { n: (live.reaction?.n ?? 0) + 1, name: e.name, kind: e.kind } });
        return;
      }
      if (e.type === "group-done") {
        const live = useRoomLive.getState();
        live.set({ groupDone: { n: (live.groupDone?.n ?? 0) + 1, minutes: e.minutes, names: e.names, mine: !!live.me && e.handles.includes(live.me) }, invite: null });
        return;
      }
      if (e.type !== "snapshot") return;
      const room = e.room;
      const skew = room.serverNow - Date.now();
      const before = useRoomLive.getState();
      useRoomLive.getState().set({ room, skew });
      checkGroup(room);
      if (!room.group && before.invite) useRoomLive.getState().set({ invite: null });
      // a sweep may have dropped us (sleeping laptop); rejoin
      const me = useRoomLive.getState().me;
      if (!me || !room.members.some((x) => x.id === me)) void join().then(() => void beat());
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

    // this member's own timer, as the room shows it
    const beat = async () => {
      const subjectId = useTimer.getState().subjectId;
      const subject =
        useRoomPrefs.getState().shareSubject && subjectId
          ? await getDb()
              .subjects.get(subjectId)
              .then((x) => (x && !x.deletedAt ? { name: x.name.slice(0, 30), color: x.color } : null))
              .catch(() => null)
          : null;
      const todayMs = Math.round((await todayFocusMinutes(Date.now())) * 60_000);
      // the timer read after the awaits: a beat begun before joining a group must not report the old countdown after it
      const t = useTimer.getState();
      const now = Date.now();
      const state = t.status === "running" ? (t.phase === "focus" ? "focus" : "break") : t.status === "paused" ? "paused" : "idle";
      void sendRoom({
        type: "heartbeat",
        state,
        mode: t.mode,
        at: now,
        // pauses taken out: now − since is the time this stretch has run
        since: state === "idle" ? null : now - (t.phase === "focus" ? focusedMs(t, now) : now - (t.startedAt ?? now)),
        endsAt: state === "focus" || state === "break" ? t.endsAt : null,
        subject,
        todayMs,
      });
    };
    const every = window.setInterval(() => void beat(), 15_000);
    // tell the room right away when I start, pause, stop, move on or change subject
    const offTimer = useTimer.subscribe((s, prev) => {
      // endsAt too: joining a group moves a running focus's end without changing anything else
      if (s.status !== prev.status || s.phase !== prev.phase || s.mode !== prev.mode || s.subjectId !== prev.subjectId || s.endsAt !== prev.endsAt) void beat();
    });
    const offShare = useRoomPrefs.subscribe((s, prev) => {
      if (s.shareSubject !== prev.shareSubject) void beat();
    });

    const leave = () => navigator.sendBeacon?.(`/api/rooms/${code}`, new Blob([JSON.stringify({ type: "leave", id, session })], { type: "application/json" }));
    window.addEventListener("pagehide", leave);

    listen();

    return () => {
      window.clearTimeout(reopen);
      es.close();
      window.clearInterval(every);
      offShare();
      offScene();
      offName();
      offTimer();
      window.removeEventListener("pagehide", leave);
      leave();
      useTimer.getState().setRoom(null);
      useRoomLive.getState().set({ code: null, room: null, connected: false });
    };
  }, [code]);
}
