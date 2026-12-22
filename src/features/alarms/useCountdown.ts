"use client";

import { useEffect, useState } from "react";
import { clockNow } from "@/lib/clock";
import { useAlarms } from "./store";

/** ms left on the countdown, re-rendering once a second while it runs. */
export function useCountdownLeft() {
  const c = useAlarms((s) => s.countdown);
  const [now, setNow] = useState(() => clockNow());
  useEffect(() => {
    if (!c?.endsAt) return;
    const id = window.setInterval(() => setNow(clockNow()), 250);
    return () => window.clearInterval(id);
  }, [c?.endsAt]);
  if (!c) return 0;
  return c.endsAt ? Math.max(0, c.endsAt - now) : (c.left ?? 0);
}
