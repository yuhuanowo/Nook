"use client";

import { useEffect } from "react";
import { useUi } from "../store";
import { keyName, listCommands } from "./registry";

const TYPING = "input,textarea,select,[contenteditable=''],[contenteditable='true']";
const SPACE_BLOCK = "button,a,[role=slider],[role=switch],[role=menuitem],[role=tab],[role=radio]";

export function useHotkeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = useUi.getState();
      const t = e.target as HTMLElement | null;
      const typing = !!t?.closest?.(TYPING);

      // palette: Ctrl/Cmd+K, Ctrl+Space
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") || (e.ctrlKey && e.key === " ")) {
        e.preventDefault();
        ui.setPalette(!ui.paletteOpen);
        return;
      }
      if (typing || ui.paletteOpen || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (ui.helpOpen && e.key !== "?") return;
      const k = keyName(e);
      if (k === "Space" && t?.closest?.(SPACE_BLOCK)) return;
      const cmd = listCommands().find((c) => c.shortcut === k);
      if (!cmd) return;
      e.preventDefault();
      cmd.run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
