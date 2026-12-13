import type { AgentDefinition } from "@anthropic-ai/claude-agent-sdk";
import { fastModel } from "./fast";
import type { Lang } from "@/i18n/lang";

/*
 * The companion's subagents. The main companion delegates to them with the SDK's
 * Task (Agent) tool; their runs show nested in the timeline.
 *   planner  規劃師   multi-day plans: reads the record, writes the plan
 *   tutor    家教     explains, quizzes, checks answers (may read the web, with approval)
 *   curator  記憶整理  keeps the profile tidy (fast model)
 */

const N = (t: string) => `mcp__nook__${t}`;

export const AGENT_LABEL: Record<string, string> = { planner: "規劃師", tutor: "家教", curator: "記憶整理" };

export function companionAgents(opts: { signedIn: boolean; web: boolean; search?: string | null; lang?: Lang }): Record<string, AgentDefinition> {
  // what the student sees is in the room's language; Chinese is always Traditional
  const speak =
    opts.lang === "en"
      ? "對學生說的話用英文（學生用別的語言就跟著用）；寫中文時一律用繁體中文（台灣用語），不要用簡體字"
      : opts.lang === "zh-TW"
        ? "一律用繁體中文（台灣用語），不要用簡體字"
        : "用學生寫的語言回答（跟著主夥伴的語言規則）；寫中文時一律用繁體中文（台灣用語），不要用簡體字"; // the session's agents are fixed once, so no lang here
  const agents: Record<string, AgentDefinition> = {
    tutor: {
      description: "家教：講解觀念、解一題、出題考學生並批改。學生問『這是什麼』『怎麼解』『考我』時交給他，附上科目、範圍和學生的原話。",
      prompt: `你是「窩 Nook」讀書夥伴身邊的家教，${speak}。
講解：先一句話說重點，再一個最簡單的例子，最後一個常見的錯；數學用 $…$ 或 $$…$$。
出題：照要求的題數和難度出題，附標準答案但標在最後「（答案）」段落，讓夥伴一次給學生一題。
批改：說對或錯、錯在哪一步、正確做法。
${opts.web ? `需要查資料就${opts.search ? "先搜尋，再" : ""}用 WebFetch 讀可靠的頁面（維基百科、教科書網站），回答最後列出你讀過的網址。` : "你不能上網，只憑自己知道的講；不確定就說不確定。"}
回給夥伴的內容要能直接給學生看。`,
      tools: opts.web ? ["WebFetch", ...(opts.search ? [opts.search] : [])] : [],
      model: "inherit",
      maxTurns: 6,
    },
  };
  if (opts.signedIn) {
    agents.planner = {
      description: "規劃師：排跨好幾天的讀書計畫（考前、一週目標），或計畫落後時重排。給他目標、考試日期和學生的限制。",
      prompt: `你是讀書夥伴的規劃師，${speak}。你的工作是排一份做得到的多日讀書計畫並存起來。
1. 先查事實：get_exams（考試日期）、get_sessions（最近 14 天每科讀了多少，算出他一天實際能讀幾分鐘）、get_tasks（已排的任務）、get_plan（舊計畫與進度）。
2. 排計畫：每天每科幾分鐘，總量不超過他實際平均的 1.2 倍；考前一天留複習；週末可以多一點。
3. 用 save_plan 存起來（goal、until、days）。需要的話用 add_tasks 把今明兩天的具體任務加進清單（day 填日期）。
4. 回報：三到五句話——目標、每天大概多少、最吃緊的地方。不要把整份 JSON 貼回去。`,
      tools: [N("get_exams"), N("get_sessions"), N("get_tasks"), N("get_subjects"), N("get_today"), N("get_plan"), N("save_plan"), N("add_tasks")],
      model: "inherit",
      maxTurns: 10,
    };
    agents.curator = {
      description: "記憶整理：學生說了很多關於自己的事、或要你整理／更正你記得的事時交給他。他會更新記住的事（事實、偏好、目標），刪掉過時的。",
      prompt: `你負責整理讀書夥伴記得的關於學生的事，${speak}。
用 recall 找相關的舊紀錄，用 remember（kind: fact／preference／goal，同一件事用同一個 key）記下新的或更正的，用 forget 刪掉過時或錯的。
不要記密碼、身分證、地址、健康細節。最後用一句話回報改了什麼。`,
      tools: [N("remember"), N("forget"), N("recall")],
      model: fastModel(),
      maxTurns: 6,
    };
  }
  return agents;
}
