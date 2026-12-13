"use client";

import { Fragment } from "react";
import { MathRenderer } from "@yuhuanowo/yunui/content";
import "katex/dist/katex.min.css";

/** Split a line of text into plain runs and $…$ / $$…$$ formulas. Pure, for tests. */
export function splitMath(text: string): { math: boolean; s: string }[] {
  const out: { math: boolean; s: string }[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > at) out.push({ math: false, s: text.slice(at, m.index) });
    out.push({ math: true, s: (m[1] ?? m[2]).trim() });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ math: false, s: text.slice(at) });
  return out;
}

/** One line of text with its formulas typeset inline (KaTeX), Markdown marks dropped: for short things like a question or an answer in a list. */
export function InlineMath({ text, className }: { text: string; className?: string }) {
  const flat = text
    .replace(/^#+\s*/gm, "")
    .replace(/\*\*|__/g, "")
    .replace(/\s*\n\s*/g, " ");
  return <span className={className}>{splitMath(flat).map((p, i) => (p.math ? <MathRenderer key={i} math={p.s} className="text-[1em]" /> : <Fragment key={i}>{p.s}</Fragment>))}</span>;
}
