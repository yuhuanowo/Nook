import type { Readable } from "node:stream";
import { bytesOf } from "@/lib/agent/skill-md";
import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import { getTableConfig, type PgColumn } from "drizzle-orm/pg-core";
import { createTranslator } from "next-intl";
import { getServerDb } from "@/lib/db/server";
import * as s from "@/lib/db/schema";
import { MESSAGES } from "@/i18n/messages";
import type { Lang } from "@/i18n/lang";
import { SECTIONS, type Section } from "./export-spec";
import { slices, zipStream, type ZipEntry } from "./export-zip";

/*
 * The server side of "Download my data": a zip that is written as it is read. data.json is produced a page of rows at
 * a time, files are read one by one when the archive reaches them, notes and quizzes are small Markdown files.
 */

const PAGE = 500;
const enc = (v: unknown) => JSON.stringify(v);

/** a file name that is safe on every system: no separators, no control characters, no leading dots, not too long */
export function safeName(raw: string, fallback: string): string {
  const cleaned = Array.from(raw.normalize("NFC"))
    .map((c) => (c.charCodeAt(0) < 32 || /[\\/:*?"<>|]/.test(c) ? "_" : c))
    .join("")
    .trim()
    .replace(/^\.+/, "")
    .replace(/\s+/g, " ");
  const name = cleaned.length > 100 ? cleaned.slice(0, 100).trim() : cleaned;
  return name || fallback;
}

/** `folder/name` made unique: a second "a.pdf" becomes "a (2).pdf" */
export function uniquePath(taken: Set<string>, folder: string, name: string): string {
  const dot = name.lastIndexOf(".");
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  let candidate = `${folder}/${name}`;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${folder}/${base} (${n})${ext}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

const EXT: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "image/avif": ".avif", "video/mp4": ".mp4", "video/webm": ".webm" };
const COMPRESSED = /^(image|video|audio)\/|pdf|zip|officedocument|msword|epub/i;

function section(db: ReturnType<typeof getServerDb>, sec: Section, userId: string) {
  const cfg = getTableConfig(sec.table);
  const cols = Object.entries(sec.table).filter(([, c]) => typeof c === "object" && c !== null && "name" in c && "dataType" in c) as [string, PgColumn][];
  const pk = cols.filter(([, c]) => c.primary).map(([, c]) => c);
  const order = pk.length ? pk : (cfg.primaryKeys[0]?.columns ?? []);
  const owner = (sec.table as unknown as Record<string, PgColumn>)[sec.owner ?? "userId"];
  const omit = new Set(sec.omit ?? []);
  const pick = Object.fromEntries(cols.filter(([k]) => !omit.has(k)));
  return { owner, order, pick, where: eq(owner, userId) as SQL, db };
}

/** One section as `"key": [row, row…]`, read a page at a time. */
async function* sectionJson(db: ReturnType<typeof getServerDb>, sec: Section, userId: string): AsyncGenerator<string> {
  const { owner, order, pick } = section(db, sec, userId);
  yield `${enc(sec.key)}: [`;
  let first = true;
  for (let offset = 0; ; offset += PAGE) {
    const rows = (await db
      .select(pick)
      .from(sec.table)
      .where(eq(owner, userId))
      .orderBy(...order.map((c) => asc(c)))
      .limit(PAGE)
      .offset(offset)) as Record<string, unknown>[];
    for (const r of rows) {
      yield `${first ? "\n  " : ",\n  "}${enc(sec.clean ? sec.clean(r) : r)}`;
      first = false;
    }
    if (rows.length < PAGE) break;
  }
  yield first ? "]" : "\n]";
}

/** calendar_items belongs to the person through its link */
async function* calendarItemsJson(db: ReturnType<typeof getServerDb>, userId: string): AsyncGenerator<string> {
  yield `"calendarItems": [`;
  const own = db.select({ id: s.calendarLinks.id }).from(s.calendarLinks).where(eq(s.calendarLinks.userId, userId));
  let first = true;
  for (let offset = 0; ; offset += PAGE) {
    const rows = await db
      .select()
      .from(s.calendarItems)
      .where(inArray(s.calendarItems.linkId, own))
      .orderBy(asc(s.calendarItems.linkId), asc(s.calendarItems.kind), asc(s.calendarItems.localId))
      .limit(PAGE)
      .offset(offset);
    for (const r of rows) {
      yield `${first ? "\n  " : ",\n  "}${enc(r)}`;
      first = false;
    }
    if (rows.length < PAGE) break;
  }
  yield first ? "]" : "\n]";
}

async function* dataJson(userId: string): AsyncGenerator<string> {
  const db = getServerDb();
  const [me] = await db
    .select({
      id: s.user.id,
      name: s.user.name,
      email: s.user.email,
      emailVerified: s.user.emailVerified,
      image: s.user.image,
      role: s.user.role,
      createdAt: s.user.createdAt,
      updatedAt: s.user.updatedAt,
    })
    .from(s.user)
    .where(eq(s.user.id, userId));
  const methods = await db.select({ provider: s.account.providerId, since: s.account.createdAt }).from(s.account).where(eq(s.account.userId, userId));
  yield `{\n"format": "export-1",\n"exportedAt": ${enc(new Date().toISOString())},\n"account": ${enc({ ...me, signInMethods: methods.map((m) => ({ provider: m.provider === "credential" ? "password" : m.provider, since: m.since })) })},\n`;
  for (const sec of SECTIONS) {
    yield* sectionJson(db, sec, userId);
    yield ",\n";
  }
  yield* calendarItemsJson(db, userId);
  yield "\n}\n";
}

type T = (k: string, v?: Record<string, string | number>) => string;
const translator = (lang: Lang) => createTranslator({ locale: lang, messages: MESSAGES[lang], namespace: "export", onError: () => {} }) as unknown as T;

function questionMd(q: s.QuizQuestion, n: number, t: T): string {
  const out = [`### ${n}. ${q.prompt}`, ""];
  if (q.choices?.length) out.push(`${t("md.choices")}:`, ...q.choices.map((c, i) => `${i + 1}. ${c}`), "");
  const ans = Array.isArray(q.answer)
    ? q.answer.map((i) => q.choices?.[i] ?? String(i + 1)).join("; ")
    : typeof q.answer === "number"
      ? (q.choices?.[q.answer] ?? String(q.answer + 1))
      : String(q.answer);
  out.push(`**${t("md.answer")}:** ${ans}`);
  if (q.explanation) out.push("", `**${t("md.explanation")}:** ${q.explanation}`);
  if (q.source?.name) out.push("", `${t("md.sources")}: ${q.source.name}${q.source.page ? ` (${t("md.page", { n: q.source.page })})` : ""}`);
  return out.join("\n");
}

function itemMarkdown(i: typeof s.studyItems.$inferSelect, t: T): string {
  const head = `# ${i.title || t("untitled")}\n\n`;
  const sources = i.sources?.length ? `\n\n## ${t("md.sources")}\n\n${i.sources.map((x) => `- ${x.name ?? x.fileId ?? ""}${x.page ? ` (${t("md.page", { n: x.page })})` : ""}`).join("\n")}\n` : "\n";
  if (i.kind !== "quiz") return head + (i.body ?? "") + sources;
  return `${head}${i.body ? `${i.body}\n\n` : ""}## ${t("md.questions")}\n\n${(i.questions ?? []).map((q, n) => questionMd(q, n + 1, t)).join("\n\n")}\n${sources}`;
}

function readme(lang: Lang, who: { email: string }): string {
  const t = translator(lang);
  const date = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "zh-TW", { dateStyle: "long" }).format(new Date());
  return [
    `# ${t("readme.title")}`,
    "",
    t("readme.intro", { date, email: who.email }),
    "",
    `- ${t("readme.dataJson")}`,
    `- ${t("readme.files")}`,
    `- ${t("readme.scenes")}`,
    `- ${t("readme.workspace")}`,
    `- ${t("readme.skills")}`,
    `- ${t("readme.markdown")}`,
    "",
    t("readme.left"),
    "",
  ].join("\n");
}

/** Everything the zip holds, as entries that read their own bytes when it is their turn. */
async function exportEntries(userId: string, lang: Lang): Promise<ZipEntry[]> {
  const db = getServerDb();
  const t = translator(lang);
  const [me] = await db.select({ email: s.user.email }).from(s.user).where(eq(s.user.id, userId));
  const entries: ZipEntry[] = [
    {
      path: "README.md",
      chunks: async function* () {
        yield readme(lang, me ?? { email: "" });
      },
    },
    { path: "data.json", chunks: () => dataJson(userId) },
  ];
  const taken = new Set<string>(["readme.md", "data.json"]);

  // the person's files: one folder per subject, bytes read one file at a time
  const subjectName = new Map((await db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.userId, userId))).map((r) => [r.id, r.name]));
  const files = await db
    .select({ id: s.studyFiles.id, name: s.studyFiles.name, mime: s.studyFiles.mime, subjectId: s.studyFiles.subjectId })
    .from(s.studyFiles)
    .where(eq(s.studyFiles.userId, userId))
    .orderBy(asc(s.studyFiles.createdAt), asc(s.studyFiles.id));
  for (const f of files) {
    const folder = f.subjectId ? safeName(subjectName.get(f.subjectId) ?? "", t("unsorted")) : t("unsorted");
    entries.push({
      path: uniquePath(taken, `files/${folder}`, safeName(f.name, "file")),
      store: COMPRESSED.test(f.mime),
      chunks: async function* () {
        const [b] = await getServerDb().select({ bytes: s.studyBlobs.bytes }).from(s.studyBlobs).where(eq(s.studyBlobs.fileId, f.id));
        if (b) yield* slices(b.bytes);
      },
    });
  }

  // custom scenes (the soft-deleted ones are gone from the person's point of view)
  const scenes = await db
    .select({ id: s.userScenes.id, name: s.userScenes.name, mime: s.userScenes.mime })
    .from(s.userScenes)
    .where(and(eq(s.userScenes.userId, userId), eq(s.userScenes.deleted, false)))
    .orderBy(asc(s.userScenes.createdAt), asc(s.userScenes.id));
  for (const sc of scenes) {
    entries.push({
      path: uniquePath(taken, "scenes", safeName(sc.name, "scene") + (EXT[sc.mime] ?? "")),
      store: true,
      chunks: async function* () {
        const [b] = await getServerDb().select({ bytes: s.userSceneBlobs.bytes }).from(s.userSceneBlobs).where(eq(s.userSceneBlobs.sceneId, sc.id));
        if (b) yield* slices(b.bytes);
      },
    });
  }

  // the person's own skills, each a folder (SKILL.md and its files) that can be uploaded again
  const skills = await db.select({ name: s.userSkills.name, files: s.userSkills.files }).from(s.userSkills).where(eq(s.userSkills.userId, userId)).orderBy(asc(s.userSkills.name));
  for (const sk of skills)
    for (const [p, text] of Object.entries(sk.files)) {
      const parts = p.split("/");
      const name = parts.pop()!;
      entries.push({
        path: uniquePath(taken, ["skills", safeName(sk.name, "skill"), ...parts.map((x) => safeName(x, "folder"))].join("/"), safeName(name, "file")),
        store: false,
        chunks: async function* () {
          yield Buffer.from(bytesOf(text));
        },
      });
    }

  // the companion's workspace: what was attached and what it wrote, under their own paths
  const ws = await db
    .select({ path: s.userWorkspaceFiles.path, mime: s.userWorkspaceFiles.mime })
    .from(s.userWorkspaceFiles)
    .where(eq(s.userWorkspaceFiles.userId, userId))
    .orderBy(asc(s.userWorkspaceFiles.path));
  for (const w of ws) {
    const parts = w.path.split("/");
    const name = parts.pop()!;
    entries.push({
      path: uniquePath(taken, ["workspace", ...parts.map((x) => safeName(x, "folder"))].join("/"), safeName(name, "file")),
      store: COMPRESSED.test(w.mime),
      chunks: async function* () {
        const [b] = await getServerDb()
          .select({ bytes: s.userWorkspaceFiles.bytes })
          .from(s.userWorkspaceFiles)
          .where(and(eq(s.userWorkspaceFiles.userId, userId), eq(s.userWorkspaceFiles.path, w.path)));
        if (b) yield* slices(b.bytes);
      },
    });
  }

  // notes, study packs and quizzes as Markdown
  const items = await db
    .select({ id: s.studyItems.id, kind: s.studyItems.kind, title: s.studyItems.title })
    .from(s.studyItems)
    .where(eq(s.studyItems.userId, userId))
    .orderBy(asc(s.studyItems.createdAt), asc(s.studyItems.id));
  const DIR = { note: "notes", pack: "packs", quiz: "quizzes" } as const;
  for (const it of items) {
    entries.push({
      path: uniquePath(taken, DIR[it.kind], `${safeName(it.title, t("untitled"))}.md`),
      chunks: async function* () {
        const [row] = await getServerDb().select().from(s.studyItems).where(eq(s.studyItems.id, it.id));
        if (row) yield itemMarkdown(row, t);
      },
    });
  }
  return entries;
}

/** The archive for one person, as a stream. */
export async function exportStream(userId: string, lang: Lang): Promise<Readable> {
  return zipStream(await exportEntries(userId, lang));
}
