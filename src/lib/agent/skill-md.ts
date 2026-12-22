import { createHash } from "node:crypto";
import { parse, stringify } from "yaml";

/*
 * A SKILL.md, read as Claude Code reads it (https://code.claude.com/docs/en/skills): every field is optional, a name left
 * out is the folder's, a description left out is the first line, and front matter that isn't YAML leaves a skill without
 * fields. What a field may do here is decided in `skillForCli`.
 */

export interface SkillMd {
  name: string;
  description: string;
  /** more about when to use it, added to the description in the list the companion picks from */
  whenToUse?: string;
  /** what to type after the name ("[主題] [題數]"), shown in the menu */
  argumentHint?: string;
  /** names of the arguments, for $name in the text */
  arguments: string[];
  /** the companion may start it by itself (not with disable-model-invocation) */
  auto: boolean;
  /** it is in the / menu (not with user-invocable: false) */
  manual: boolean;
  effort?: string;
  /** runs in a helper of its own */
  fork: boolean;
  agent?: string;
  disallowedTools: string[];
  body: string;
}

const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
const yes = (v: unknown) => v === true || /^(true|yes|on|1)$/i.test(str(v));
const no = (v: unknown) => v === false || /^(false|no|off|0)$/i.test(str(v));
const list = (v: unknown, by: RegExp) => (Array.isArray(v) ? v.map(str) : str(v).split(by)).filter(Boolean);
const lines = (v: unknown) => str(v).replace(/\s*\n\s*/g, " ");

/** A name to type after "/": spaces become dashes; characters nobody can see or type go. */
const NAME = /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,63}$/u;
export function skillName(raw: string): string | null {
  const n = raw
    .normalize("NFC")
    .replace(/[\p{C}]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
  return NAME.test(n) ? n : null;
}

/** Null when there is nothing to do in it, or no usable name. */
export function parseSkill(md: string, folder = ""): SkillMd | null {
  const m = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(md);
  let f: Record<string, unknown> = {};
  if (m)
    try {
      const y = parse(m[1], { schema: "core", logLevel: "error" });
      if (y && typeof y === "object" && !Array.isArray(y)) f = y as Record<string, unknown>;
    } catch {
      // "argument-hint: [a] [b]" and "description: use when: …" aren't YAML, but everyone writes them: then each field is
      // read by itself, and one that still isn't YAML is taken as written
      for (const part of m[1].split(/\r?\n(?=[A-Za-z_-]+:(?:\s|$))/)) {
        const kv = /^([A-Za-z_-]+):[ \t]*([\s\S]*)$/.exec(part);
        if (!kv) continue;
        try {
          f[kv[1]] = (parse(part, { schema: "core", logLevel: "error" }) as Record<string, unknown>)[kv[1]];
        } catch {
          f[kv[1]] = kv[2].trim();
        }
      }
    }
  const body = (m ? md.slice(m[0].length) : md.replace(/^\uFEFF/, "")).trim();
  const name = skillName(str(f.name)) ?? skillName(folder);
  if (!body || !name) return null;
  const first = body.split("\n").find((l) => l.trim()) ?? "";
  const effort = str(f.effort).toLowerCase();
  return {
    name,
    description: lines(f.description) || first.replace(/^#+\s*/, "").trim(),
    ...(lines(f.when_to_use) ? { whenToUse: lines(f.when_to_use) } : {}),
    // [topic] without quotes is a YAML list
    ...(f["argument-hint"] ? { argumentHint: Array.isArray(f["argument-hint"]) ? `[${f["argument-hint"].map(str).join(", ")}]` : lines(f["argument-hint"]) } : {}),
    arguments: list(f.arguments, /[\s,]+/).filter((a) => /^[A-Za-z_][\w-]*$/.test(a)),
    auto: !yes(f["disable-model-invocation"]),
    manual: !no(f["user-invocable"]),
    ...(/^(low|medium|high|xhigh|max)$/.test(effort) ? { effort } : {}),
    fork: str(f.context) === "fork",
    ...(str(f.agent) ? { agent: str(f.agent) } : {}),
    disallowedTools: list(f["disallowed-tools"], /[\s,]+/),
    body,
  };
}

/** The folder a skill is written to, and so its name inside the SDK, which turns letters other than a–z into dashes. */
export const skillSlug = (name: string) => (/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) ? name : `s-${createHash("sha256").update(name).digest("hex").slice(0, 10)}`);

/**
 * The SKILL.md the CLI gets. What describes the skill and how it is started passes through. What would run or allow
 * something on this server by a file's word does not: `hooks` and `shell` (commands on this machine), `allowed-tools` (the
 * student's OK is theirs to give), `model` (the student picks it). A command to run first (!`…`) becomes a step the
 * companion takes in its sandbox, as Claude Code does in auto mode.
 */
export function skillForCli(s: SkillMd, agents: string[]): string {
  const front: Record<string, unknown> = {
    name: s.name,
    description: s.description,
    ...(s.whenToUse ? { when_to_use: s.whenToUse } : {}),
    ...(s.argumentHint ? { "argument-hint": s.argumentHint } : {}),
    ...(s.arguments.length ? { arguments: s.arguments } : {}),
    ...(s.auto ? {} : { "disable-model-invocation": true }),
    ...(s.manual ? {} : { "user-invocable": false }),
    ...(s.effort ? { effort: s.effort } : {}),
    ...(s.fork ? { context: "fork", background: false, agent: s.agent && agents.includes(s.agent) ? s.agent : "general-purpose" } : {}),
    // Bash is the sandbox's tool here
    ...(s.disallowedTools.length ? { "disallowed-tools": s.disallowedTools.map((t) => t.replace(/^Bash(?=\(|$)/, "mcp__nook__bash")) } : {}),
  };
  // i18n: keep (the model reads these)
  const first = (cmd: string) => `〔先用 bash 執行下面的指令，把輸出當成這裡的內容：${cmd}〕`;
  const body = s.body
    .replace(/^```!\s*\n([\s\S]*?)\n```[ \t]*$/gm, (_, c: string) => `${first("")}\n\`\`\`bash\n${c}\n\`\`\``)
    .replace(/(^|\s)!`([^`\n]+)`/gm, (_, before: string, c: string) => `${before}${first(`\`${c}\``)}`);
  return `---\n${stringify(front, { lineWidth: 0 })}---\n${body}\n`;
}

/** Nook's own skills, by the names they have in the menu. */
const BUILT_IN: Record<string, string> = {
  plan: "plan",
  split: "split",
  quiz: "quiz",
  explain: "explain",
  review: "review",
  計畫: "plan",
  拆任務: "split",
  考我: "quiz",
  解釋: "explain",
  回顧: "review",
}; // i18n: keep

export interface Asked {
  /** what the SDK is given: the first skill by its full name, with what follows as its arguments */
  text: string;
  /** the skill it starts, as typed */
  skill?: string;
  /** more of them named in the message: to be started by the companion */
  also: { name: string; ref: string; args: string }[];
}

/**
 * "/name what to do": the skill a message starts, as in Claude Code — one's own by its name, then Nook's. Several at the
 * start are stacked, each with the words after them; one named further on is a skill the student allows and may want.
 */
export function readSlash(message: string, own: { name: string; ref: string }[]): Asked {
  const find = (word: string) => {
    const w = word.replace(/^(mine|nook):/, "");
    const mine = word.startsWith("nook:") ? undefined : (own.find((s) => s.name === w || s.ref === `mine:${w}`) ?? own.find((s) => s.name.toLowerCase() === w.toLowerCase()));
    if (mine) return { name: mine.name, ref: mine.ref };
    const built = word.startsWith("mine:") ? undefined : BUILT_IN[w.toLowerCase()];
    return built ? { name: w, ref: `nook:${built}` } : null;
  };
  let rest = message.trim();
  const start: { name: string; ref: string }[] = [];
  for (let i = 0; i < 6; i++) {
    const m = /^\/(\S+)(?:\s+|$)/.exec(rest);
    const s = m && find(m[1]);
    if (!m || !s) break;
    start.push(s);
    rest = rest.slice(m[0].length);
  }
  const named = [...rest.matchAll(/(?:^|\s)\/([^\s/，。、！？,.!?]+)(?=\s|$)/g)].map((m) => find(m[1])).filter((s): s is NonNullable<typeof s> => !!s);
  const seen = new Set(start.map((s) => s.ref));
  const later = named.filter((s) => !seen.has(s.ref) && (seen.add(s.ref), true));
  if (!start.length) return { text: message, also: later.map((s) => ({ ...s, args: "" })) };
  return { text: `/${start[0].ref}${rest ? ` ${rest}` : ""}`, skill: start[0].name, also: [...start.slice(1).map((s) => ({ ...s, args: rest })), ...later.map((s) => ({ ...s, args: "" }))] };
}

/** A file that isn't text (a font, a picture) is kept as this and its base64. */
const BINARY = "data:application/octet-stream;base64,";
export const keep = (bytes: Uint8Array): string => {
  try {
    const s = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    if (!s.includes("\u0000")) return s;
  } catch {}
  return BINARY + Buffer.from(bytes).toString("base64");
};
export const isBinary = (kept: string) => kept.startsWith(BINARY);
export const bytesOf = (kept: string) => (kept.startsWith(BINARY) ? Buffer.from(kept.slice(BINARY.length), "base64") : kept);
