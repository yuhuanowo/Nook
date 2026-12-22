"use client";

import { useEffect } from "react";
import { useRoomUi } from "@/features/room/store";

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

/** Opening a panel folds an expanded player back into its pill, so the two never stack. */
export function useFoldOnPanel(expanded: boolean, fold: () => void) {
  const panel = useRoomUi((s) => s.panel);
  const settings = useRoomUi((s) => s.settings);
  useEffect(() => {
    if (expanded && (panel || settings)) fold();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel, settings]);
}
