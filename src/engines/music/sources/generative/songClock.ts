import { create } from "zustand";

/** Where the playing generated song is, for the system's Now Playing progress bar. Tiny on purpose (no engine import). */
export const useSongClock = create<{ startedAt: number; length: number; pausedAt: number | null }>()(() => ({ startedAt: 0, length: 0, pausedAt: null }));
