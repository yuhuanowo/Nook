/*
 * "已經啟動任務，好了會通知你" with nothing started: a model can say it did something without calling the tool. What the
 * reply claims is checked against what really ran before the turn may end (the Stop hook in session.ts); an empty claim
 * is taken back and the model is sent to do it, or to say plainly that it hasn't.
 */

export interface Done {
  /** tools that ran in this turn and succeeded */
  tools: number;
  /** a study job was started in this turn, or one is still running */
  job: boolean;
  /** a follow-up was written down (it will really come back to the student) */
  followup: boolean;
}

// i18n: keep (what the model may write, not words on the screen)
const LATER = [
  /(在|到|於)背景|背景(處理|整理|執行|進行|作業|工作|跑|製作)/,
  /(啟動|開始|安排|建立)了?[^，。]{0,8}(背景|整理|製作)?(任務|工作|作業)/,
  /(完成|做好|整理好|弄好|寫好|好了)[^。]{0,8}(通知|提醒|告訴|叫)你/,
  /\bin the background\b|\b(started|kicked off|launched) (a|the|your) [a-z ]{0,20}(job|task)\b/i,
  /\b(notify you|let you know|ping you)\b[^.]{0,20}\b(when|once)\b|\b(when|once) it'?s (done|ready|finished)\b/i,
];
// i18n: keep
const ACTED = [
  /已經?(幫你|為你|替你|把|將)?[^，。]{0,24}?(加進|加到|加入|加好|新增|建立|存進|存到|存好|存成|排進|排好|設定好|設好|刪掉|刪除|移到|移除|換成|切換|記下|啟動|放進)/,
  /\bI(?:'ve| have)( just| already)? (added|saved|created|scheduled|moved|deleted|removed|set up|started)\b/i,
];
// a question or offer ("要我放到背景做嗎？"), something not done, or about an earlier turn: no claim about this one
// i18n: keep
const NOT_A_CLAIM = /[？?]\s*$|嗎|要不要|需要我|如果|可以幫你|沒有|還沒|無法|不能|不會|剛才|剛剛|之前|上次|\b(if|would you|shall I|want me|can't|cannot|haven't|didn't|earlier|before)\b/i;

/** What the reply claims that did not happen: "job" (work going on after it), "act" (something changed), or null. */
export function emptyClaim(text: string, done: Done): "job" | "act" | null {
  const says = (text.match(/[^。！!？?\n]+[。！!？?]?/g) ?? []).filter((s) => !NOT_A_CLAIM.test(s.trim()));
  if (!done.job && !done.followup && says.some((s) => LATER.some((r) => r.test(s)))) return "job";
  if (!done.tools && !done.job && says.some((s) => ACTED.some((r) => r.test(s)))) return "act";
  return null;
}

/** What the model is told when its claim is taken back. i18n: keep (the model reads it) */
export const TAKE_BACK: Record<"job" | "act", string> = {
  job: "你剛才的回覆說事情已經在做、好了會通知，但這一輪沒有啟動任何背景工作，所以什麼都不會發生。那段回覆已經收回，學生看不到。現在真的去做：整理資料就呼叫 start_study_job（files 用檔案 id，不知道就先 list_materials）；能馬上做完的就直接讀完、用工具存好。工具成功之後再重新寫一次完整的回覆。做不到就直說沒有開始和原因，不要再說已經在做或會通知。",
  act: "你剛才的回覆說已經做了某件事，但這一輪沒有任何工具成功執行，所以並沒有做。那段回覆已經收回，學生看不到。現在真的呼叫工具去做，成功之後再重新寫一次完整的回覆；做不到就直說沒有做和原因。",
};

// i18n: keep
const NEXT = [
  /(然後|接著|接下來|繼續|續|下一步|現在|再來)[^。！？!?\n]{0,12}(寫|做|讀|跑|建|畫|檢查|執行|處理|整理|驗|改|修|補|看|轉|產生|生成)[^。！？!?\n]{0,60}[。.…：:]?\s*$/,
  /(查|看|確認|檢查|核對|試|改|修|補)(一下|看看)[^。！？!?\n]{0,40}[。.…：:]?\s*$/,
  /(^|[.!:]\s+)(check|verify|fix|finish|re-?run|continu)\w*\b[^!?\n]{0,160}$/i,
  /\b(next|now|then|continuing|moving on|let me|I'll|I will)\b[^!?\n]{0,120}$/i,
];
// words to the student about the student ("接下來你可以讀第五章"), offers and questions are an ending
// i18n: keep
const FOR_THEM = /你|您|[？?]\s*$|要不要|需要的話|\b(you|your|if)\b/i;

/** The last thing said announces the next step ("03 完成，然後寫 04") instead of being the end of the work. */
export function announcesNext(last: string): boolean {
  // file names ("src/04.html") would read as ends of sentences
  const line =
    last
      .trim()
      .replace(/`[^`]*`/g, "X")
      .split(/\n+/)
      .at(-1)
      ?.trim() ?? "";
  const s = (line.match(/[^。！!？?]+[。！!？?]?/g) ?? []).at(-1)?.trim() ?? "";
  return !!s && !FOR_THEM.test(s) && NEXT.some((r) => r.test(s));
}

/** What the model is told when it stops halfway. i18n: keep (the model reads it) */
export const GO_ON = (left: string[], idle = 0) =>
  `${idle ? "你又停下來了，而且這次什麼都沒做。這一則回覆不要寫任何說明，直接呼叫一個工具（要組成檔案就呼叫 make_pdf 或 make_docx，要改檔案就呼叫 Edit 或 bash）。" : ""}你說了下一步卻停下來了，工作還沒做完${left.length ? `（清單上還有：${left.slice(0, 8).join("、")}）` : ""}。沒有人會替你接著做：現在就呼叫工具做下一步，一直做到成品完成並交給學生。清單上做完的用 TaskUpdate 標完成，不做的就刪掉。真的做不下去，才停下來說做到哪、卡在哪。`;
