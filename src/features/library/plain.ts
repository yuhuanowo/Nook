/** A snippet as plain reading text: no Markdown marks, LaTeX turned into symbols. */
export function plain(md: string): string {
  return md
    .replace(/^#+\s*/gm, "")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/^\|?\s*-{3,}.*$/gm, "")
    .replace(/\|/g, " ")
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1)/($2)")
    .replace(/\\lim_\{([^}]*)\}/g, "lim[$1] ")
    .replace(/\\(to|rightarrow)\b/g, "→")
    .replace(/\\cdot\b/g, "·")
    .replace(/\\times\b/g, "×")
    .replace(/\\(leq?|le)\b/g, "≤")
    .replace(/\\(geq?|ge)\b/g, "≥")
    .replace(/\\infty\b/g, "∞")
    .replace(/\\(sin|cos|tan|ln|log|exp)\b/g, "$1")
    .replace(/\^\{([^}]*)\}/g, "^$1")
    .replace(/_\{([^}]*)\}/g, "_$1")
    .replace(/\\[a-zA-Z]+/g, "")
    .replace(/\\[,;:! ]/g, " ")
    .replace(/\$+/g, "")
    .replace(/[{}]/g, "")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}
