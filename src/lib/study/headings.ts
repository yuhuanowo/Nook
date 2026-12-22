/*
 * A long text written section by section gets its headings from as many answers: 第 1 節, 2., 三、, two fourth ones. Put
 * together, each section is one "## 3. …" with "### 3.1 …" under it, numbered in the order they were handed in.
 */

// i18n: keep (what models number headings with)
const NUMBER = /^(?:第\s*[\d一二三四五六七八九十]+\s*[節章部]分?|\d+(?:\.\d+)+\.?|\d+[.、．:：)]|[一二三四五六七八九十]+[、.．:：]|[(（][\d一二三四五六七八九十]+[)）])\s*[:：、.]?\s*/;

/** The section's own headings, renumbered as the `n`th; formulas, code and text are left alone. */
export function numberSection(markdown: string, n: number): string {
  const lines = markdown.trim().split("\n");
  let fence = false;
  const at: { i: number; level: number; title: string }[] = [];
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (m) at.push({ i, level: m[1].length, title: m[2].replace(NUMBER, "") || m[2] });
  });
  // a section that doesn't open with its title keeps its headings as they are: there is nothing to number them under
  if (!at.length || lines.slice(0, at[0].i).some((l) => l.trim())) return lines.join("\n");
  const top = at[0].level;
  const second = Math.min(...at.filter((h) => h.level > top).map((h) => h.level), 7);
  let sub = 0;
  for (const [k, h] of at.entries()) {
    if (k === 0) lines[h.i] = `## ${n}. ${h.title}`;
    else if (h.level <= second) lines[h.i] = `### ${n}.${++sub} ${h.title}`;
    else lines[h.i] = `${"#".repeat(Math.min(6, 3 + h.level - second))} ${h.title}`;
  }
  return lines.join("\n");
}
