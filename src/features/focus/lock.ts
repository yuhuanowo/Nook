"use client";

import { create } from "zustand";
import { useTimer } from "@/features/timer/store";
import { useRoomPrefs } from "@/features/room/store";

/*
 * 專注鎖定: a focus you can't casually walk out of. A web page can't stop anyone leaving — it can't block other
 * apps, the keyboard's system keys or the home gesture — so this is as far as a page goes, and honest about it:
 * - full screen (where the browser has it), the keyboard captured where the browser allows it (Chrome: Esc must
 *   then be held to leave full screen), the screen kept awake (useWakeLock);
 * - nothing else in the room: no panels, no dock, no shortcuts; no pause — the one way out is holding 放棄;
 * - closing or reloading the page asks first;
 * - leaving (another app, out of full screen) is noted, and on return the room says for how long and offers to
 *   go back in;
 * - on Apple devices, where the system can lock a person into one app (引導使用模式) or turn on a Focus mode
 *   (through a shortcut they make), the room points there — those really hold.
 */

export interface LockState {
  locked: boolean;
  /** times this lock was left, and when the latest leaving began (null while here) */
  leaves: number;
  awaySince: number | null;
  /** the latest time away, shown on return until dismissed */
  lastAwayMs: number | null;
  /** out of full screen while locked (left with Esc, or the browser dropped it) */
  outOfFullscreen: boolean;
  /** show the 引導使用模式 how-to (the first lock on an iPhone or iPad) */
  guide: boolean;
}

export const GUIDE_KEY = "nook.lock.guide";

export const useLock = create<LockState>(() => ({ locked: false, leaves: 0, awaySince: null, lastAwayMs: null, outOfFullscreen: false, guide: false }));

/**
 * Leaving the page to open 捷徑 (we did it) isn't leaving: excused until the page is back, at most `ms` — then
 * leaving counts again.
 */
let excusedUntil = 0;
export const excuseLeaving = (ms: number) => void (excusedUntil = Date.now() + ms);
export const leavingExcused = () => Date.now() < excusedUntil;
if (typeof document !== "undefined")
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") setTimeout(() => (excusedUntil = 0), 0);
  });

/** The lock outlives a reload (or 捷徑 coming back by reloading): "1", or "shortcut" when it ran the person's 捷徑. */
const KEY = "nook.lock";

type KeyboardLock = { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void };
const keyboard = () => (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;

/** Whether this browser can capture the keyboard in full screen (Chrome and Edge; not Safari or Firefox). */
export const canLockKeyboard = () => typeof navigator !== "undefined" && typeof keyboard()?.lock === "function";

/** Apple's own: iPhone, iPad (which says it is a Mac, but has touch), Mac. */
export function appleDevice(): "ios" | "mac" | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Macintosh/.test(ua)) return "mac";
  return null;
}

/** The 捷徑 (Shortcuts) URL that runs the person's own shortcut with "on" / "off", then comes back here. */
export function shortcutUrl(name: string, on: boolean, back: string) {
  const q = new URLSearchParams({ name, input: "text", text: on ? "on" : "off", "x-success": back });
  return `shortcuts://x-callback-url/run-shortcut?${q.toString().replace(/\+/g, "%20")}`;
}

async function enterFullscreen() {
  try {
    if (!document.fullscreenElement && document.fullscreenEnabled) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    /* no element full screen (iPhone), or refused */
  }
  try {
    // only works in full screen; captures what the browser lets a page have (Esc becomes hold-to-leave)
    if (document.fullscreenElement) await keyboard()?.lock?.();
  } catch {
    /* not here */
  }
}

const onBeforeUnload = (e: BeforeUnloadEvent) => {
  e.preventDefault();
  e.returnValue = ""; // the browser shows its own "leave this page?" question
};

const onVisibility = () => {
  const s = useLock.getState();
  if (!s.locked) return;
  if (document.visibilityState === "hidden") {
    if (!leavingExcused()) useLock.setState({ awaySince: Date.now() });
    return;
  }
  if (s.awaySince != null) useLock.setState({ leaves: s.leaves + 1, lastAwayMs: Date.now() - s.awaySince, awaySince: null });
};

const onFullscreen = () => {
  const s = useLock.getState();
  if (!s.locked) return;
  useLock.setState({ outOfFullscreen: document.fullscreenEnabled && !document.fullscreenElement });
};

let offTimer: (() => void) | null = null;

/** What a lock hangs on the page (also what a restored one needs). */
function attach() {
  document.documentElement.dataset.locked = "true";
  window.addEventListener("beforeunload", onBeforeUnload);
  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("fullscreenchange", onFullscreen);
  // the lock ends with the focus: done, given up, or moved on from
  offTimer?.();
  offTimer = useTimer.subscribe((s, prev) => {
    if (s.phase !== "focus" || (s.status === "idle" && prev.status !== "idle")) releaseLock();
  });
}

/** Lock this focus (from a click: full screen needs one), starting it if it isn't running. */
export async function engageLock() {
  // already locked (a second press, the palette): only back into full screen — no new count, no second 捷徑
  if (useLock.getState().locked) return returnToLock();
  // from a break too: locking means focusing now
  if (useTimer.getState().phase !== "focus") useTimer.getState().setPhase("focus");
  const t = useTimer.getState();
  if (t.status !== "running") t.start();
  // the first lock on an iPhone or iPad: the system's own 引導使用模式 holds where a page can't
  const guide = appleDevice() === "ios" && !localStorage.getItem(GUIDE_KEY);
  useLock.setState({ locked: true, leaves: 0, awaySince: null, lastAwayMs: null, outOfFullscreen: false, guide });
  attach();
  const name = useRoomPrefs.getState().focusShortcut;
  if (name && appleDevice()) {
    sessionStorage.setItem(KEY, "shortcut");
    excuseLeaving(60_000);
    window.location.href = shortcutUrl(name, true, window.location.href);
  } else sessionStorage.setItem(KEY, "1");
  await enterFullscreen();
}

/**
 * On opening the room: a lock that was on when the page went away (a reload, a crash, 捷徑 coming back) is on
 * again while its focus still runs — out of full screen, which needs a click to go back into. If the focus ended
 * meanwhile, so does the lock (and the 捷徑 it ran is run with off).
 */
export function restoreLock() {
  const was = sessionStorage.getItem(KEY);
  if (!was || useLock.getState().locked) return;
  const t = useTimer.getState();
  if (t.phase === "focus" && t.status !== "idle") {
    useLock.setState({ locked: true, leaves: 0, awaySince: null, lastAwayMs: null, outOfFullscreen: !!document.fullscreenEnabled && !document.fullscreenElement, guide: false });
    attach();
    return;
  }
  sessionStorage.removeItem(KEY);
  offShortcut(was);
}

function offShortcut(was: string | null) {
  const name = useRoomPrefs.getState().focusShortcut;
  if (was !== "shortcut" || !name || !appleDevice()) return;
  excuseLeaving(60_000);
  window.location.href = shortcutUrl(name, false, window.location.href);
}

/** Back in after leaving: full screen again (needs the click), and the note put away. */
export async function returnToLock() {
  useLock.setState({ lastAwayMs: null });
  await enterFullscreen();
  onFullscreen();
}

/** End the lock. `keep`: only take it off the page (the room is going away) — it comes back with the room while its focus runs. */
export function releaseLock({ keep = false } = {}) {
  if (!useLock.getState().locked) return;
  const was = sessionStorage.getItem(KEY);
  if (!keep) sessionStorage.removeItem(KEY);
  useLock.setState({ locked: false, awaySince: null, lastAwayMs: null, outOfFullscreen: false, guide: false });
  delete document.documentElement.dataset.locked;
  window.removeEventListener("beforeunload", onBeforeUnload);
  document.removeEventListener("visibilitychange", onVisibility);
  document.removeEventListener("fullscreenchange", onFullscreen);
  offTimer?.();
  offTimer = null;
  try {
    keyboard()?.unlock?.();
  } catch {
    /* nothing locked */
  }
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  if (!keep) offShortcut(was);
}

/** 放棄: the focus ends here (a minute or more of it is still kept, as with 重來), and so does the lock. */
export function giveUp() {
  useTimer.getState().reset();
  releaseLock();
}
