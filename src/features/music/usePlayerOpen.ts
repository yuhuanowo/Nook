"use client";

import { useEffect } from "react";

/** An expanded player card is as big as a panel: the clock steps aside for it too. */
export function usePlayerOpen(open: boolean) {
  useEffect(() => {
    if (!open) return;
    document.documentElement.dataset.player = "open";
    return () => {
      delete document.documentElement.dataset.player;
    };
  }, [open]);
}
