import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { searchTerms } from "@/lib/agent/memory";
import { getServerDb } from "@/lib/db/server";
import { studyBlobs, studyChunks, studyFiles, studyItems, studySources, subjects } from "@/lib/db/schema";
import { cosine, embed } from "./embed";
import { chunk, kindOf, MAX_FILE, MAX_TOTAL, readDoc, readPdf, readSlides, readText, toJpeg, type Kind, type Page } from "./extract";
import { code, StudyError } from "./codes";
import { startJob } from "./jobs";
import { localOcr } from "./local-ocr";
import { reportRoleFailure } from "@/lib/agent/roles";
import { ocrPage, type OcrResult } from "./ocr";
import { roleModel } from "@/lib/agent/roles";

/*
 * The subject folders (科目資料夾): uploaded files, their text by page, and search over it.
 * Upload stores the bytes and starts a background job that reads the text (OCR for scans and
 * photos, page by page with progress), cuts it into pieces and embeds them when it can.
 */

type StudyFile = Omit<typeof studyFiles.$inferSelect, "userId">;

export class LibraryError extends Error {
  constructor(
    public code: "too-big" | "full" | "unsupported" | "no-asr" | "not-found",
    message: string,
  ) {
    super(message);
  }
}

const FILE_COLS = {
  id: studyFiles.id,
  subjectId: studyFiles.subjectId,
  name: studyFiles.name,
  mime: studyFiles.mime,
  kind: studyFiles.kind,
  size: studyFiles.size,
  status: studyFiles.status,
  error: studyFiles.error,
  pages: studyFiles.pages,
  chars: studyFiles.chars,
  pageInfo: studyFiles.pageInfo,
  jobId: studyFiles.jobId,
  createdAt: studyFiles.createdAt,
  updatedAt: studyFiles.updatedAt,
};

export async function listFiles(userId: string, subjectId?: string | null): Promise<StudyFile[]> {
  const where = subjectId === undefined ? eq(studyFiles.userId, userId) : and(eq(studyFiles.userId, userId), subjectId === null ? isNull(studyFiles.subjectId) : eq(studyFiles.subjectId, subjectId));
  return getServerDb().select(FILE_COLS).from(studyFiles).where(where).orderBy(desc(studyFiles.createdAt));
}

export async function getFile(userId: string, id: string): Promise<StudyFile | null> {
  const [f] = await getServerDb()
    .select(FILE_COLS)
    .from(studyFiles)
    .where(and(eq(studyFiles.userId, userId), eq(studyFiles.id, id)));
  return f ?? null;
}

export async function usedBytes(userId: string): Promise<number> {
  const [r] = await getServerDb()
    .select({ n: sql<number>`coalesce(sum(${studyFiles.size}), 0)::bigint` })
    .from(studyFiles)
    .where(eq(studyFiles.userId, userId));
  return Number(r?.n ?? 0);
}

/** Store an upload and start reading it. Returns the file row (status "processing") at once. */
export async function addFile(userId: string, input: { name: string; mime: string; bytes: Buffer; subjectId: string | null; threadId?: string | null }): Promise<StudyFile> {
  const kind = kindOf(input.name, input.mime);
  // the messages below are for the logs; the route words the refusal from `code` (_errors.ts)
  if (!kind) throw new LibraryError("unsupported", "unsupported file type");
  if (input.bytes.length > MAX_FILE) throw new LibraryError("too-big", `file too big (max ${MAX_FILE / 1024 / 1024} MB)`);
  if (kind === "audio" && !(await roleModel("transcription"))) throw new LibraryError("no-asr", "the gateway has no transcription model");
  const id = randomUUID();
  const now = Date.now();
  const db = getServerDb();
  // the quota check and the insert under one per-person lock: two uploads at once each saw room for themselves and
  // together went past the limit
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"study-quota:" + userId}))`);
    const [used] = await tx
      .select({ n: sql<number>`coalesce(sum(${studyFiles.size}), 0)::bigint` })
      .from(studyFiles)
      .where(eq(studyFiles.userId, userId));
    if (Number(used.n) + input.bytes.length > MAX_TOTAL) throw new LibraryError("full", `folder full (max ${MAX_TOTAL / 1024 / 1024} MB per person)`);
    await tx.insert(studyFiles).values({
      id,
      userId,
      subjectId: input.subjectId,
      name: input.name.slice(0, 200),
      mime: input.mime || "application/octet-stream",
      kind,
      size: input.bytes.length,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(studyBlobs).values({ fileId: id, bytes: input.bytes });
  });
  const jobId = await startJob(userId, { kind: "ingest", title: code("ingestTitle", { name: input.name }), threadId: input.threadId, steps: [code("stepRead")] }, (ctx) =>
    ingest(userId, id, kind, input.bytes, input.mime, ctx).catch(async (e) => {
      // whatever went wrong, the file must not stay "reading" forever
      const msg = ctx.signal.aborted ? code("stopped") : e instanceof StudyError ? e.text : readFailed(e);
      await db.update(studyFiles).set({ status: "failed", error: msg, updatedAt: Date.now() }).where(eq(studyFiles.id, id));
      throw e;
    }),
  );
  await db.update(studyFiles).set({ jobId }).where(eq(studyFiles.id, id));
  return (await getFile(userId, id))!;
}

/** What to store when reading a file broke: the reason when there is one (an error's own text is English or code). */
const readFailed = (e: unknown) => (e instanceof Error && e.message ? code("readFailed", { reason: e.message.slice(0, 80) }) : code("readFailedPlain"));

type Ctx = Parameters<Parameters<typeof startJob>[2]>[0];

async function ingest(userId: string, fileId: string, kind: Kind, bytes: Buffer, mime: string, ctx: Ctx) {
  const db = getServerDb();
  const fail = async (msg: string) => {
    await db.update(studyFiles).set({ status: "failed", error: msg, updatedAt: Date.now() }).where(eq(studyFiles.id, fileId));
    throw new StudyError(msg, "could not read the file");
  };
  await ctx.step(0, "running");
  let pages: Page[];
  try {
    pages =
      kind === "pdf"
        ? await readPdf(bytes)
        : kind === "slides"
          ? await readSlides(bytes)
          : kind === "doc"
            ? await readDoc(bytes)
            : kind === "text"
              ? readText(bytes)
              : kind === "image"
                ? [{ page: 1, text: "", image: { data: await toJpeg(bytes), mime: "image/jpeg" } }]
                : [];
  } catch (e) {
    return fail(e instanceof Error && e.message ? code("cantRead", { reason: e.message.slice(0, 80) }) : code("cantReadFormat"));
  }
  if (kind === "audio") pages = await transcribe(bytes, mime);
  const scans = pages.filter((p) => p.image);
  const labels = [code("stepRead"), ...scans.map((p) => (kind === "image" ? code("stepOcrImage") : code("stepOcrPage", { page: p.page }))), code("stepIndex")];
  await ctx.setSteps(
    labels.map((label, i) => ({
      label,
      state: i === 0 ? "done" : "pending",
      ...(i === 0 ? { detail: scans.length ? code("detailMixed", { text: pages.length - scans.length, scans: scans.length }) : code("detailPages", { pages: pages.length }) } : {}),
    })),
  );

  const info: StudyFile["pageInfo"] = [];
  // the vision model (verified to read images) when there is one; else, or when it fails on a page
  // (rate limit, timeout), the local engine — every scan gets read
  let vision = scans.length ? await roleModel("vision") : null;
  for (let k = 0; k < scans.length; k++) {
    if (ctx.signal.aborted) throw new Error("cancelled");
    const p = scans[k];
    await ctx.step(1 + k, "running");
    let r: OcrResult | null = null;
    let engine: "model" | "local" = "model";
    let why = "";
    if (vision) {
      try {
        r = await ocrPage(p.image!, { model: vision, signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(120_000)]) });
        if (!r.markdown) r = null;
      } catch (e) {
        why = e instanceof Error && /429|rate|limit/i.test(e.message) ? "LocalRate" : "LocalSilent";
        // a model that refuses a picture outright (a 4xx) is set aside for OCR for an hour; trouble that passes isn't
        const status = Number(/^vision (\d{3})/.exec(e instanceof Error ? e.message : "")?.[1] ?? 0);
        if (status) reportRoleFailure("vision", vision!, status, e instanceof Error ? e.message : "");
        // the person sees "本機辨識"; whoever runs the server needs to know why the model missed
        if (!ctx.signal.aborted) console.warn(`[nook] vision OCR failed on page ${p.page}, reading it locally:`, e instanceof Error ? e.message : e);
        // two misses in a row: stop asking the model for this file
        if (k > 0 && info.at(-1)?.engine === "local") vision = null;
      }
    }
    if (!r) {
      engine = "local";
      try {
        r = await localOcr(p.image!);
      } catch (e) {
        // the person sees "辨識失敗"; whoever runs the server needs the reason
        console.error(`[nook] local OCR failed on page ${p.page}:`, e);
        info.push({ page: p.page, method: "ocr", engine, confidence: 0, chars: 0 });
        await ctx.step(1 + k, "failed", code("ocrFailed"));
        continue;
      }
    }
    p.text = r.markdown;
    info.push({ page: p.page, method: "ocr", engine, ...(engine === "model" ? { model: vision! } : {}), confidence: r.confidence, chars: r.markdown.length });
    const what = engine === "local" ? why || "Local" : r.kind === "handwritten" ? "Handwritten" : r.kind === "mixed" ? "Mixed" : "Printed";
    await ctx.step(1 + k, r.markdown ? "done" : "failed", code(`ocr${what}`, { pct: Math.round(r.confidence * 100) }));
  }
  for (const p of pages) if (!p.image) info.push({ page: p.page, method: kind === "audio" ? "transcript" : "text", chars: p.text.length });
  info.sort((a, b) => a.page - b.page);

  // pieces for search, embedded when there is a model
  const last = labels.length - 1;
  await ctx.step(last, "running");
  const rows = pages.flatMap((p) => chunk(p.text).map((text, ord) => ({ id: randomUUID(), userId, fileId, page: p.page, ord, text })));
  const [file] = await db.select({ subjectId: studyFiles.subjectId }).from(studyFiles).where(eq(studyFiles.id, fileId));
  const vec = await embed(rows.map((r) => r.text));
  await db.delete(studyChunks).where(eq(studyChunks.fileId, fileId));
  for (let i = 0; i < rows.length; i += 200)
    await db.insert(studyChunks).values(rows.slice(i, i + 200).map((r, j) => ({ ...r, subjectId: file?.subjectId ?? null, embedding: vec?.vectors[i + j] ?? null, embedModel: vec?.model ?? null })));
  await ctx.step(last, "done", vec ? code("indexSemantic", { count: rows.length }) : code("indexKeyword", { count: rows.length }));

  const chars = pages.reduce((n, p) => n + p.text.length, 0);
  const unread = info.filter((x) => x.method === "ocr" && !x.chars).length;
  await db
    .update(studyFiles)
    .set({
      status: chars ? "ready" : "failed",
      error: chars ? (unread ? code("unread", { count: unread }) : null) : code("noText"),
      pages: pages.length,
      chars,
      pageInfo: info,
      updatedAt: Date.now(),
    })
    .where(eq(studyFiles.id, fileId));
  return { fileId, pages: pages.length, chars, ocrPages: scans.length };
}

/** A recording → one "page" per ~3000 characters of transcript. */
async function transcribe(bytes: Buffer, mime: string): Promise<Page[]> {
  const { gatewayBase, gatewayHeaders, reportRoleFailure } = await import("@/lib/agent/roles");
  const { gatewayFetch } = await import("@/lib/agent/creds");
  const model = await roleModel("transcription");
  if (!model) throw new Error("no-asr");
  const form = new FormData();
  form.append("model", model);
  form.append("file", new Blob([new Uint8Array(bytes)], { type: mime || "audio/mpeg" }), "lecture");
  const r = await gatewayFetch(`${gatewayBase()}/v1/audio/transcriptions`, { method: "POST", headers: gatewayHeaders(), body: form, signal: AbortSignal.timeout(10 * 60_000) });
  if (!r.ok) {
    reportRoleFailure("transcription", model, r.status, await r.text().catch(() => ""));
    throw new Error(`transcription failed (${r.status})`);
  }
  const j = (await r.json()) as { text?: string };
  return readText(Buffer.from(j.text ?? ""));
}

export async function deleteFile(userId: string, id: string) {
  await getServerDb()
    .delete(studyFiles)
    .where(and(eq(studyFiles.userId, userId), eq(studyFiles.id, id)));
}

export async function moveFile(userId: string, id: string, subjectId: string | null) {
  const db = getServerDb();
  await db
    .update(studyFiles)
    .set({ subjectId, updatedAt: Date.now() })
    .where(and(eq(studyFiles.userId, userId), eq(studyFiles.id, id)));
  await db
    .update(studyChunks)
    .set({ subjectId })
    .where(and(eq(studyChunks.userId, userId), eq(studyChunks.fileId, id)));
}

export async function fileBytes(userId: string, id: string): Promise<{ file: StudyFile; bytes: Buffer } | null> {
  const file = await getFile(userId, id);
  if (!file) return null;
  const [b] = await getServerDb().select({ bytes: studyBlobs.bytes }).from(studyBlobs).where(eq(studyBlobs.fileId, id));
  return b ? { file, bytes: b.bytes } : null;
}

/** Pages `from`..`to` (1-based, inclusive) of a file's text, capped so a tool result stays readable. */
export async function readPages(userId: string, id: string, from = 1, to = from + 4, maxChars = 12_000) {
  const file = await getFile(userId, id);
  if (!file) throw new LibraryError("not-found", "file not found");
  const rows = await getServerDb()
    .select({ page: studyChunks.page, ord: studyChunks.ord, text: studyChunks.text })
    .from(studyChunks)
    .where(and(eq(studyChunks.fileId, id), sql`${studyChunks.page} between ${from} and ${to}`))
    .orderBy(asc(studyChunks.page), asc(studyChunks.ord));
  const pages = new Map<number, string[]>();
  for (const r of rows) pages.set(r.page, [...(pages.get(r.page) ?? []), r.text]);
  let out = "";
  let lastPage = from - 1;
  let cut = false;
  for (const [page, parts] of [...pages.entries()].sort((a, b) => a[0] - b[0])) {
    // i18n: keep (the model reads this)
    const block = `--- 第 ${page} 頁 ---\n${parts.join("\n")}\n`;
    if (out && out.length + block.length > maxChars) {
      cut = true;
      break;
    }
    out += block.slice(0, maxChars);
    lastPage = page;
  }
  // pages with nothing on them (a blank slide) were read too: only the length limit leaves some for the next call
  if (!cut) lastPage = Math.max(lastPage, Math.min(to, file.pages));
  return { file: { id: file.id, name: file.name, pages: file.pages, status: file.status }, from, to: lastPage, text: out, more: lastPage < file.pages };
}

interface Hit {
  /** a file's id, or "" for a note or pack (then itemId) */
  fileId: string;
  itemId?: string;
  /** a kept web page (then name is its title and url is set) */
  sourceId?: string;
  url?: string;
  name: string;
  page: number;
  text: string;
  score: number;
}

/**
 * Search the folders: meaning (cosine over embeddings) when the embedding model is there,
 * blended with keyword hits (full text for latin words, 2-character pieces for CJK).
 */
export async function searchLibrary(
  userId: string,
  query: string,
  opts: { subjectId?: string | null; fileIds?: string[]; limit?: number } = {},
): Promise<{ hits: Hit[]; mode: "semantic" | "keyword" }> {
  const limit = opts.limit ?? 6;
  const db = getServerDb();
  const scope = [
    eq(studyChunks.userId, userId),
    ...(opts.subjectId !== undefined ? [opts.subjectId === null ? isNull(studyChunks.subjectId) : eq(studyChunks.subjectId, opts.subjectId)] : []),
    ...(opts.fileIds?.length ? [inArray(studyChunks.fileId, opts.fileIds)] : []),
  ];
  const scores = new Map<string, { row: { id: string; fileId: string | null; itemId: string | null; sourceId: string | null; page: number; text: string }; score: number }>();

  // keyword
  const terms = searchTerms(query);
  if (terms.length) {
    const hits = sql<number>`(${sql.join(
      terms.map((t) => sql`(case when ${studyChunks.text} ilike ${"%" + t + "%"} then 1 else 0 end)`),
      sql` + `,
    )})::float / ${terms.length} + ts_rank(to_tsvector('simple', ${studyChunks.text}), plainto_tsquery('simple', ${query}))`;
    const rows = await db
      .select({ id: studyChunks.id, fileId: studyChunks.fileId, itemId: studyChunks.itemId, sourceId: studyChunks.sourceId, page: studyChunks.page, text: studyChunks.text, score: hits })
      .from(studyChunks)
      .where(and(...scope, or(sql`to_tsvector('simple', ${studyChunks.text}) @@ plainto_tsquery('simple', ${query})`, ...terms.map((t) => ilike(studyChunks.text, `%${t}%`)))))
      .orderBy(desc(hits))
      .limit(limit * 3);
    for (const r of rows) scores.set(r.id, { row: r, score: Math.min(1, Number(r.score)) * 0.6 });
  }

  // meaning
  let mode: "semantic" | "keyword" = "keyword";
  const model = await roleModel("embedding");
  if (model) {
    // a search shouldn't wait on a slow gateway: no vector in 6 s → keywords only
    const q = await embed([query], { model, timeoutMs: 6000 });
    if (q) {
      const rows = await db
        .select({
          id: studyChunks.id,
          fileId: studyChunks.fileId,
          itemId: studyChunks.itemId,
          sourceId: studyChunks.sourceId,
          page: studyChunks.page,
          text: studyChunks.text,
          embedding: studyChunks.embedding,
        })
        .from(studyChunks)
        .where(and(...scope, eq(studyChunks.embedModel, q.model)));
      if (rows.length) mode = "semantic";
      for (const r of rows) {
        const c = cosine(q.vectors[0], r.embedding ?? []);
        const prev = scores.get(r.id);
        scores.set(r.id, { row: r, score: (prev?.score ?? 0) + c });
      }
    }
  }

  const top = [...scores.values()].sort((a, b) => b.score - a.score).slice(0, limit);
  const names = new Map((await db.select({ id: studyFiles.id, name: studyFiles.name }).from(studyFiles).where(eq(studyFiles.userId, userId))).map((f) => [f.id, f.name]));
  const itemIds = [...new Set(top.map((t) => t.row.itemId).filter((x): x is string => !!x))];
  if (itemIds.length) for (const it of await db.select({ id: studyItems.id, title: studyItems.title }).from(studyItems).where(inArray(studyItems.id, itemIds))) names.set(it.id, it.title);
  const sourceIds = [...new Set(top.map((t) => t.row.sourceId).filter((x): x is string => !!x))];
  const urls = new Map<string, string>();
  if (sourceIds.length)
    for (const src of await db.select({ id: studySources.id, title: studySources.title, url: studySources.url }).from(studySources).where(inArray(studySources.id, sourceIds))) {
      names.set(src.id, src.title);
      urls.set(src.id, src.url);
    }
  return {
    hits: top.map(({ row, score }) => ({
      fileId: row.fileId ?? "",
      ...(row.itemId ? { itemId: row.itemId } : {}),
      ...(row.sourceId ? { sourceId: row.sourceId, url: urls.get(row.sourceId) } : {}),
      name: names.get(row.fileId ?? row.itemId ?? row.sourceId ?? "") ?? "",
      page: row.page,
      text: row.text,
      score: Math.round(score * 1000) / 1000,
    })),
    mode,
  };
}

/** The student's subjects, id → name (synced rows; deleted ones are skipped). */
export async function subjectNames(userId: string): Promise<Map<string, string>> {
  const rows = await getServerDb()
    .select({ id: subjects.id, name: subjects.name })
    .from(subjects)
    .where(and(eq(subjects.userId, userId), isNull(subjects.deletedAt)));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Read a stored file again from its bytes (a failed or stuck ingest); used by /admin → 內容與儲存. */
export async function retryFile(userId: string, id: string): Promise<boolean> {
  const got = await fileBytes(userId, id);
  if (!got) return false;
  const { file, bytes } = got;
  const db = getServerDb();
  await db.delete(studyChunks).where(eq(studyChunks.fileId, id));
  await db.update(studyFiles).set({ status: "processing", error: null, updatedAt: Date.now() }).where(eq(studyFiles.id, id));
  const jobId = await startJob(userId, { kind: "ingest", title: code("reingestTitle", { name: file.name }), steps: [code("stepRead")] }, (ctx) =>
    ingest(userId, id, file.kind as Kind, bytes, file.mime, ctx).catch(async (e) => {
      const msg = ctx.signal.aborted ? code("stopped") : e instanceof StudyError ? e.text : readFailed(e);
      await db.update(studyFiles).set({ status: "failed", error: msg, updatedAt: Date.now() }).where(eq(studyFiles.id, id));
      throw e;
    }),
  );
  await db.update(studyFiles).set({ jobId }).where(eq(studyFiles.id, id));
  return true;
}
