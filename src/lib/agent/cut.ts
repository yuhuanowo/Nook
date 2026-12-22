/*
 * A long document can hit the model's output limit in the middle: the call still arrives, with the text broken off, and
 * would be saved as if it were whole. The signs of a break are in the last lines.
 */
export function looksCut(md: string): boolean {
  const text = md.trimEnd();
  if (!text) return true;
  // a code block or a displayed formula that never closes
  if ((text.match(/^ {0,3}(```|~~~)/gm) ?? []).length % 2) return true;
  const plain = text.replace(/^ {0,3}(```|~~~)[\s\S]*?^ {0,3}\1.*$/gm, "");
  if ((plain.match(/\$\$/g) ?? []).length % 2) return true;
  const last = plain.split("\n").at(-1) ?? "";
  if ((last.match(/\*\*/g) ?? []).length % 2) return true;
  const inline = last.replace(/\$\$/g, "").replace(/\\\$/g, "");
  if ((inline.match(/\$/g) ?? []).length % 2) return true;
  if ((last.match(/[（(]/g) ?? []).length > (last.match(/[）)]/g) ?? []).length) return true;
  // a heading with nothing under it
  return /^#{1,6}\s/.test(last);
}

/** i18n: keep (the model reads it) */
export const CUT = "內容在中間斷掉了（一次寫太長），沒有存。把內容分成好幾節，一節一節寫好交出來，不要一次寫完整份。";
