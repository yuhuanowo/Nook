"use client";

import { useSyncExternalStore } from "react";

/** Whether a CSS media query matches right now (false on the server, so only use it in client-only trees like the room). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (on) => {
      const m = matchMedia(query);
      m.addEventListener("change", on);
      return () => m.removeEventListener("change", on);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}
