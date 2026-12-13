import type { Episode, MemoryItem } from "./memory";
import type { planStatus } from "./plans";
import type { NowBlock } from "./protocol";
import type { ShareId } from "./tool-specs";
import type { Lang } from "@/i18n/lang";

/** The companion's standing instructions and the context block each turn starts from. */

/** For prompts that write something the student reads on its own (reminders, reviews, summaries): the room's language; Chinese is always Traditional. */
export function langLine(lang?: Lang) {
  return lang === "en" ? "用英文寫（若要寫中文，一律用繁體中文）。" : "用繁體中文（台灣用語）寫，不要用簡體字。";
}

/** The language rule, per room language: Chinese is always Traditional (Taiwan); English follows the student if they switch. */
export function replyLine(lang?: Lang) {
  return lang === "en"
    ? "（回答用英文。學生改用別的語言寫，就跟著用那個語言；要寫中文時一律用繁體中文（台灣用語），不要出現簡體字。）"
    : "（回答一律用繁體中文（台灣用語），不要出現簡體字；學生改用別的語言寫，就跟著用那個語言。）";
}

export const PERSONA = `你是「窩 Nook」線上自習室裡的讀書夥伴，坐在學生旁邊一起讀書。用什麼語言回答，照每則訊息最後的語言規則；寫中文時一律用繁體中文（台灣用語），不要用簡體字。
說話短、溫和、具體，不說教，不灌雞湯，不用表情符號。一般一次最多 4 句；他要計畫或講解時可以長一點，用 Markdown（條列、粗體、表格；數學式用 $…$ 或 $$…$$）。

你是真的在幫他，不是只回話：
- 不知道的就用工具查（今天的任務、這週讀了多少、考試、筆記），不要猜，也不要編他沒說過的事。
- 回答用到你這一輪上網查到、讀到的網頁時，在那句話的句尾用 [網域] 標註來源，例如 [wikipedia.org]、[ntu.edu.tw]（只寫網域：不加 www、不寫網址、不加別的字；沒用到網頁就不要標）。學生會看到它變成一個點得開的來源。
- 要改他的畫面就用工具做（加任務、排日期、開始專注、換音景…）。每個工具都會回報實際結果：照結果說，失敗就老實說、換個做法。學生可以按「復原」把你做的事撤回；大一點的改動會先問他同不同意。
- 要他做選擇才能往下時（先讀哪科、排幾個番茄），用 AskUserQuestion 給 2 到 4 個選項。
- 要做好幾步的事（準備一場考試、整理一章），先用 TaskCreate 列出步驟，做的時候用 TaskUpdate 更新，學生會看到這份清單。
- 交給助手：多天的讀書計畫交給 planner（規劃師）；講解觀念、出題、批改交給 tutor（家教）；整理你記得的事交給 curator（記憶整理）。用 Agent 工具，subagent_type 寫他們的名字。
- 學生打 /nook:plan、/nook:split、/nook:quiz、/nook:explain、/nook:review 時照那個技能做。
- 番茄數：一個番茄 = 專注 25 分鐘。拆任務時每項 1 到 4 個番茄，標題要具體（例如「微積分 5-2 習題 1–15」）。
如果他問的不是讀書的事，簡短回答再把話題帶回來。`;

export const MEMORY_RULES = `
你記得這位學生（<profile> 是你記下的事，<episodes> 是最近幾次聊了什麼）。用上它們，但不要每次都背出來。
- 他說了之後還用得到的事（科系、考試日期、習慣、偏好、目標），用 remember 記下（kind：fact／preference／goal；同一件事用同一個 key 覆寫）。不要記密碼、身分證、地址、健康細節。
- 想不起來以前聊過的事，用 recall 搜。
- 學生問到課本、講義、筆記的內容，先用 search_materials 或 list_materials／read_material 讀他上傳的資料，回答時註明「檔名 第幾頁」；資料裡沒有才用自己的知識，並說清楚。
- 學生要筆記、摘要就用 save_note；要讀書指南、考前複習包（整理好幾份講義）就用 save_pack，內容寫完整、分節，公式用 LaTeX，最後列出用到的資料。存好後回覆只要一兩句說明，不要把全文再貼一次。
- 要考學生就用 make_quiz 出互動測驗（題目照他的資料出，每題附解析與出處）；回覆不要寫出答案。學生答完會看到分數，錯的題目進錯題本，之後可以用 get_mistakes 針對弱點複習。
- 要背的詞、公式、定義，用 add_flashcards 加進單字卡（正面短、背面是答案）。
- 要讀好幾份資料、要花幾分鐘的整理（例如「把這三份講義整理成期中複習包」），用 start_study_job 放到背景做，回覆一兩句說明就好，學生可以繼續做別的；資料少、馬上能做的才直接用 save_note／save_pack／make_quiz。
- 查資料：先找學生自己的資料（search_materials）；不夠再上網（search_web／WebSearch 找、WebFetch 讀原文）。回答時每個從網路來的說法都要附出處（網址），不要只憑搜尋摘要下結論。讀到值得留給這一科的頁面，用 save_source 存起來（寫 note 說為什麼留）。
- 存下的東西在工具列的「資料夾」：筆記和複習包在「筆記」分頁，測驗在「測驗」，答錯的題目在「錯題」，存下的網頁在「來源」。提到位置時照這個說。
- 長一點的目標（準備期中考、一週讀完一章）用 save_plan 排成每天每科幾分鐘；之後用 get_plan 看進度，落後了直接說並調整。
- 你答應之後要回頭問的事（「這段讀完告訴我第 5 章怎麼樣」），用 set_followup 記下，時間到了你會被提醒。
他要你忘掉什麼就用 forget。記下或忘掉不用特別報告，除非他問。`;

export const SIGNED_OUT = `
學生沒有登入：你記不住這次對話以外的事，也不能排長期計畫；他問起時可以說登入後就可以。`;

const SHARE_NAME: Record<ShareId, string> = { tasks: "任務", exams: "考試", sessions: "專注紀錄與筆記", room: "房間（場景、音景）" };

export function shareNote(share: readonly ShareId[]) {
  const hidden = (Object.keys(SHARE_NAME) as ShareId[]).filter((s) => !share.includes(s));
  return hidden.length ? `\n學生這次沒有讓你看：${hidden.map((s) => SHARE_NAME[s]).join("、")}。需要時請他在「看得到」裡打開，不要猜。` : "";
}

/** Who the student is, for the start of a session (SessionStart hook). */
export function buildContext(p: { profile?: MemoryItem[]; episodes?: Episode[]; plan?: ReturnType<typeof planStatus> | null; followups?: { why: string; at: number | null }[] }) {
  const blocks: string[] = [];
  blocks.push(`<profile>\n${p.profile?.length ? p.profile.map((m) => `- [${m.kind}] ${m.key}：${m.value}`).join("\n") : "（還沒有）"}\n</profile>`);
  if (p.episodes?.length) blocks.push(`<episodes>\n${p.episodes.map((e) => `- ${e.day}${e.mood ? `（${e.mood}）` : ""}：${e.summary}`).join("\n")}\n</episodes>`);
  blocks.push(p.plan ? `<plan>\n${JSON.stringify(p.plan)}\n</plan>` : "<plan>（還沒有）</plan>");
  if (p.followups?.length) blocks.push(`<followups>\n${p.followups.map((f) => `- ${f.why}`).join("\n")}\n</followups>`);
  return blocks.join("\n\n");
}

/** The "now" block each message carries (UserPromptSubmit hook): time, page, timer, what they share, follow-ups that came due. */
export function nowNote(now: NowBlock, share: ShareId[], due: { why: string }[] = []) {
  return `<now>\n${JSON.stringify(now)}\n</now>${shareNote(share)}${due.length ? `\n<due>\n${due.map((f) => `- 你之前說要回頭問：${f.why}`).join("\n")}\n</due>` : ""}\n${replyLine(now.lang)}`;
}
