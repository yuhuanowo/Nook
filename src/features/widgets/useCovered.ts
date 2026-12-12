"use client";

import { useEffect } from "react";

/** What can open over the widgets, and when it counts as open (an attribute on <html>). */
const SURFACES: { selector: string; when: (h: DOMStringMap) => boolean }[] = [
  { selector: "#nook-panel", when: (h) => h.panel === "open" },
  { selector: "#nook-companion", when: (h) => h.sheet === "open" },
  { selector: ".nook-float", when: (h) => h.player === "open" },
];
const GAP = 8;

const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right + GAP && a.right > b.left - GAP && a.top < b.bottom + GAP && a.bottom > b.top - GAP;

/**
 * Marks each widget the open panel / companion sheet / expanded player actually lies over
 * (`data-covered`), so only those step out; widgets elsewhere on the page stay. Rechecked when
 * one opens or closes (after its entrance settles) and when the window changes size.
 */
export function useCoveredWidgets() {
  useEffect(() => {
    let raf = 0;
    let late = 0;
    const check = () => {
      const h = document.documentElement.dataset;
      const covers = SURFACES.filter((s) => s.when(h)).flatMap((s) => [...document.querySelectorAll<HTMLElement>(s.selector)].map((e) => e.getBoundingClientRect()));
      for (const w of document.querySelectorAll<HTMLElement>(".nook-widget")) {
        const r = w.getBoundingClientRect();
        const hit = covers.some((c) => c.width > 0 && overlaps(r, c));
        if (hit) w.dataset.covered = "";
        else delete w.dataset.covered;
      }
    };
    const soon = () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(late);
      raf = requestAnimationFrame(check);
      // panels grow in; measure again once they've reached their size
      late = window.setTimeout(check, 320);
    };
    const mo = new MutationObserver(soon);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-panel", "data-sheet", "data-player"] });
    window.addEventListener("resize", soon);
    soon();
    return () => {
      mo.disconnect();
      window.removeEventListener("resize", soon);
      cancelAnimationFrame(raf);
      window.clearTimeout(late);
      for (const w of document.querySelectorAll<HTMLElement>(".nook-widget")) delete w.dataset.covered;
    };
  }, []);
}
