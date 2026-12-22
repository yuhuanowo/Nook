"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { tr } from "@/i18n/translator";

const t = (key: string, values?: Record<string, string | number>) => tr("library")(key as never, values as never) as string;

/** The subject folders as the page sees them (see /api/study/files). */
export interface LibFile {
  id: string;
  subjectId: string | null;
  name: string;
  mime: string;
  kind: "pdf" | "slides" | "doc" | "image" | "audio" | "text";
  size: number;
  status: "processing" | "ready" | "failed";
  error: string | null;
  pages: number;
  chars: number;
  pageInfo: { page: number; method: "text" | "ocr" | "transcript"; engine?: "model" | "local"; model?: string; confidence?: number; chars: number }[];
  jobId: string | null;
  createdAt: number;
}
export interface LibJob {
  id: string;
  kind: string;
  title: string;
  status: "running" | "done" | "failed" | "cancelled";
  steps: { label: string; state: "pending" | "running" | "done" | "failed"; detail?: string }[];
  progress: number;
  error: string | null;
  seen: boolean;
  result: Record<string, unknown> | null;
  createdAt: number;
  updatedAt: number;
}
interface Library {
  files: LibFile[];
  used: number;
  limits: { file: number; total: number };
  /** ocr: "model" (a verified vision model) or "local" (Tesseract) */
  can: { ocr: "model" | "local"; ocrModel?: string | null; semantic: boolean; transcribe: boolean };
}

/** The folders and their running jobs; polls every 1.5 s while anything is being read. */
export function useLibrary(enabled: boolean) {
  const [lib, setLib] = useState<Library | null>(null);
  const [jobs, setJobs] = useState<Record<string, LibJob>>({});
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/study/files", { cache: "no-store" });
      if (!r.ok) throw new Error(r.status === 401 ? "unauthorized" : `HTTP ${r.status}`);
      const next = (await r.json()) as Library;
      if (!alive.current) return;
      setLib(next);
      setError(null);
      const busy = next.files.filter((f) => f.status === "processing" && f.jobId);
      if (busy.length) {
        const got = await Promise.all(busy.map((f) => fetch(`/api/study/jobs/${f.jobId}`, { cache: "no-store" }).then((x) => (x.ok ? x.json() : null))));
        if (!alive.current) return;
        setJobs((cur) => {
          const out = { ...cur };
          for (const g of got) if (g?.job) out[g.job.id] = g.job;
          return out;
        });
      }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : t("api.cantLoad"));
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    if (!enabled) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load
    void refresh();
    return () => {
      alive.current = false;
    };
  }, [enabled, refresh]);

  const busy = !!lib?.files.some((f) => f.status === "processing");
  useEffect(() => {
    if (!enabled || !busy) return;
    const t = setInterval(() => void refresh(), 1500);
    return () => clearInterval(t);
  }, [enabled, busy, refresh]);

  return { lib, jobs, error, refresh };
}

export async function uploadFile(file: File, subjectId: string | null): Promise<{ ok: true; file: LibFile } | { ok: false; error: string }> {
  const form = new FormData();
  form.append("file", file);
  if (subjectId) form.append("subjectId", subjectId);
  const r = await fetch("/api/study/files", { method: "POST", body: form }).catch(() => null);
  if (!r) return { ok: false, error: t("api.offline") };
  const j = await r.json().catch(() => ({}));
  return r.ok ? { ok: true, file: j.file } : { ok: false, error: j.error ?? t("api.uploadFailed", { status: r.status }) };
}

export const removeFile = (id: string) =>
  fetch(`/api/study/files/${id}`, { method: "DELETE" })
    .then((r) => r.ok)
    .catch(() => false);
export const moveFile = (id: string, subjectId: string | null) =>
  fetch(`/api/study/files/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ subjectId }) });
export const cancelJob = (id: string) => fetch(`/api/study/jobs/${id}`, { method: "DELETE" });

export interface Hit {
  /** a file's id, or "" for a note / pack (itemId) or a kept web page (sourceId, url) */
  fileId: string;
  itemId?: string;
  sourceId?: string;
  url?: string;
  name: string;
  page: number;
  text: string;
  score: number;
}
export async function searchLibrary(q: string, subjectId?: string | null): Promise<{ hits: Hit[]; mode: "semantic" | "keyword" }> {
  const u = new URLSearchParams({ q });
  if (subjectId !== undefined) u.set("subject", subjectId ?? "");
  const r = await fetch(`/api/study/search?${u}`).catch(() => null);
  return r?.ok ? r.json() : { hits: [], mode: "keyword" };
}

export const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`);
