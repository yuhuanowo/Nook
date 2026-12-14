import { code, StudyError } from "./codes";
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { guardedFetch, TooBigError } from "@/lib/net/guarded-fetch";
import { checkPublicUrl, UrlError } from "@/lib/net/safe-url";
import { getServerDb } from "@/lib/db/server";
import { studyChunks, studySources } from "@/lib/db/schema";
import { zhTwWikiTitles } from "@/lib/agent/search";
import { embed } from "./embed";
import { chunk } from "./extract";

/*
 * Research sources (B5): a web page the companion read while answering, kept for a subject so
 * the answer's citations stay with the student — listed in 資料夾 → 來源, searchable like the
 * files (search_materials), and readable again later. Pages are fetched by the server, so the
 * URL gets the same guard as any address a person can type (https, no private addresses, each
 * redirect re-checked), with a size cap and a timeout.
 */

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_CHARS = 60_000;
/** A generic client name (no contact details), as sites ask of automated readers. */
const UA = "Mozilla/5.0 (compatible; NookStudyReader/1.0)";

export type Source = Omit<typeof studySources.$inferSelect, "userId">;

/** A page that couldn't be kept: `text` is a code for the student (the step in the thread), `message` the Chinese the model reads. */
export class SourceError extends StudyError {}

/** Fetch a page and keep its readable text (articles via Readability; PDFs via the text layer). */
export async function fetchReadable(raw: string): Promise<{ url: string; title: string; text: string }> {
  const url0 = await checkPublicUrl(raw, "page");
  // the guarded fetch pins each connection to the address it checked and re-checks every redirect
  const r = await guardedFetch(
    url0,
    { headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,application/pdf,text/plain;q=0.8" }, signal: AbortSignal.timeout(15_000) },
    { what: "page", maxBytes: MAX_BYTES, maxRedirects: 3 },
  ).catch((e) => {
    if (e instanceof UrlError) throw e;
    return null;
  });
  if (!r) throw new SourceError(code("pageUnreachable"), "連不上這個網頁"); // i18n: keep (the model reads it)
  const url = r.url || url0;
  if (!r.ok) throw new SourceError(code("pageStatus", { status: r.status }), `網頁回 ${r.status}`); // i18n: keep (the model reads it)
  const len = Number(r.headers.get("content-length") || 0);
  if (len > MAX_BYTES) throw new SourceError(code("pageTooBig"), "網頁太大了"); // i18n: keep (the model reads it)
  const type = r.headers.get("content-type") ?? "";
  const buf = await r.arrayBuffer().then(Buffer.from, (e) => {
    if (e instanceof TooBigError) throw new SourceError(code("pageTooBig"), "網頁太大了"); // i18n: keep (the model reads it)
    throw new SourceError(code("pageUnreachable"), "連不上這個網頁"); // i18n: keep (the model reads it)
  });
  if (buf.length > MAX_BYTES) throw new SourceError(code("pageTooBig"), "網頁太大了"); // i18n: keep (the model reads it)
  if (type.includes("pdf")) {
    const { readPdf } = await import("./extract");
    const pages = await readPdf(buf, { render: false });
    return {
      url,
      title: decodeURIComponent(new URL(url).pathname.split("/").pop() || new URL(url).hostname),
      text: pages
        .map((p) => p.text)
        .join("\n\n")
        .slice(0, MAX_CHARS),
    };
  }
  const html = buf.toString("utf8");
  if (!type.includes("html")) return { url, title: new URL(url).hostname, text: html.slice(0, MAX_CHARS) };
  return { url, ...readableHtml(html, url) };
}

/** The article in a page: Readability over a light DOM, falling back to the body's text. Pure-ish, for tests. */
export function readableHtml(html: string, url: string): { title: string; text: string } {
  const { document } = parseHTML(html);
  const title = (document.querySelector("title")?.textContent ?? "").trim() || new URL(url).hostname;
  let text = "";
  try {
    const art = new Readability(document as unknown as Document).parse();
    text = (art?.textContent ?? "").trim();
    if (art?.title) return { title: art.title.trim().slice(0, 200), text: tidy(text) };
  } catch {
    /* not an article: the body */
  }
  if (!text) {
    for (const el of document.querySelectorAll("script,style,nav,header,footer,noscript")) el.remove();
    text = document.body?.textContent ?? "";
  }
  return { title: title.slice(0, 200), text: tidy(text) };
}

const tidy = (t: string) =>
  t
    .replace(/\r/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim()
    .slice(0, MAX_CHARS);

/** Keep a page for a subject (fetched now; kept once per URL, a second save refreshes it). */
export async function saveSource(userId: string, input: { url: string; subjectId: string | null; note?: string; threadId?: string | null }): Promise<Source> {
  const page = await fetchReadable(input.url);
  if (page.text.replace(/\s/g, "").length < 80) throw new SourceError(code("pageEmpty"), "這個網頁讀不到內容（可能要登入，或內容是用程式產生的）"); // i18n: keep (the model reads it)
  const db = getServerDb();
  const now = Date.now();
  const domain = new URL(page.url).hostname.replace(/^www\./, "");
  // Chinese Wikipedia: the title as Taiwan writes it (链式法则 → 鏈式法則), without the site's suffix
  if (/^zh\.(m\.)?wikipedia\.org$/.test(domain)) {
    const stored = decodeURIComponent(new URL(page.url).pathname.split("/").pop() ?? "").replace(/_/g, " ");
    const tw = (await zhTwWikiTitles([stored])).get(stored);
    page.title = (tw ?? page.title).replace(/\s*[-–—]\s*(維基百科|维基百科).*$/, ""); // i18n: keep
  }
  const [existing] = await db
    .select({ id: studySources.id })
    .from(studySources)
    .where(and(eq(studySources.userId, userId), eq(studySources.url, page.url)));
  const id = existing?.id ?? randomUUID();
  const row = {
    subjectId: input.subjectId,
    title: page.title,
    domain,
    excerpt: page.text.slice(0, 280),
    note: (input.note ?? "").slice(0, 300),
    chars: page.text.length,
    threadId: input.threadId ?? null,
    fetchedAt: now,
  };
  if (existing) await db.update(studySources).set(row).where(eq(studySources.id, id));
  else await db.insert(studySources).values({ id, userId, url: page.url, createdAt: now, ...row });
  // searchable like the files: pieces, embedded when there is a model
  await db.delete(studyChunks).where(eq(studyChunks.sourceId, id));
  const parts = chunk(`# ${page.title}\n\n${page.text}`);
  const vec = await embed(parts).catch(() => null);
  for (let i = 0; i < parts.length; i += 200)
    await db.insert(studyChunks).values(
      parts.slice(i, i + 200).map((text, j) => ({
        id: randomUUID(),
        userId,
        sourceId: id,
        subjectId: input.subjectId,
        page: 1,
        ord: i + j,
        text,
        embedding: vec?.vectors[i + j] ?? null,
        embedModel: vec?.model ?? null,
      })),
    );
  return (await getSource(userId, id))!;
}

const COLS = {
  id: studySources.id,
  subjectId: studySources.subjectId,
  url: studySources.url,
  title: studySources.title,
  domain: studySources.domain,
  excerpt: studySources.excerpt,
  note: studySources.note,
  chars: studySources.chars,
  threadId: studySources.threadId,
  fetchedAt: studySources.fetchedAt,
  createdAt: studySources.createdAt,
};

export async function getSource(userId: string, id: string): Promise<Source | null> {
  const [r] = await getServerDb()
    .select(COLS)
    .from(studySources)
    .where(and(eq(studySources.userId, userId), eq(studySources.id, id)));
  return r ?? null;
}

export async function listSources(userId: string, subjectId?: string | null): Promise<Source[]> {
  return getServerDb()
    .select(COLS)
    .from(studySources)
    .where(and(eq(studySources.userId, userId), ...(subjectId !== undefined ? [subjectId === null ? isNull(studySources.subjectId) : eq(studySources.subjectId, subjectId)] : [])))
    .orderBy(desc(studySources.createdAt));
}

/** A kept page's text (for read_source), capped. */
export async function sourceText(userId: string, id: string, maxChars = 12_000) {
  const s = await getSource(userId, id);
  if (!s) return null;
  const rows = await getServerDb().select({ text: studyChunks.text, ord: studyChunks.ord }).from(studyChunks).where(eq(studyChunks.sourceId, id));
  const text = rows
    .sort((a, b) => a.ord - b.ord)
    .map((r) => r.text)
    .join("\n")
    .slice(0, maxChars);
  return { id: s.id, title: s.title, url: s.url, text, more: s.chars > maxChars };
}

export async function deleteSource(userId: string, id: string) {
  await getServerDb()
    .delete(studySources)
    .where(and(eq(studySources.userId, userId), eq(studySources.id, id)));
}
