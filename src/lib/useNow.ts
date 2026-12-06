"use client";

import { useEffect, useState } from "react";

/** The current time, re-rendering every `stepMs` — keeps Date.now() out of render. */
export function useNow(stepMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), stepMs);
    return () => window.clearInterval(id);
  }, [stepMs]);
  return now;
}
