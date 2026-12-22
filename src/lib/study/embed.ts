import { gatewayFetch } from "@/lib/agent/creds";
import { gatewayBase, gatewayHeaders, reportRoleFailure, roleModel } from "@/lib/agent/roles";
import { recordUsage } from "@/lib/agent/usage";

/*
 * Meaning search: the embedding role turns text into vectors, compared by cosine in the app
 * (Postgres here has no pgvector; a student's library is small enough to score in memory).
 * With no embedding model everything still works through full-text search.
 */

const BATCH = 64;
/** Asked-for size: 768 numbers is plenty for a student's notes and a quarter of the default to store and scan. */
const DIMS = 768;
const g = globalThis as { __nookEmbedDims?: boolean };

/** Vectors for these texts, or null when there is no embedding model (or it failed). */
export async function embed(texts: string[], opts: { model?: string | null; timeoutMs?: number } = {}): Promise<{ model: string; vectors: number[][] } | null> {
  const model = opts.model === undefined ? await roleModel("embedding") : opts.model;
  if (!model || !texts.length) return null;
  const vectors: number[][] = [];
  try {
    for (let i = 0; i < texts.length; i += BATCH) {
      const input = texts.slice(i, i + BATCH).map((t) => t.slice(0, 6000));
      const call = (dims: boolean) =>
        gatewayFetch(`${gatewayBase()}/v1/embeddings`, {
          method: "POST",
          headers: { ...gatewayHeaders(), "content-type": "application/json" },
          body: JSON.stringify({ model, input, ...(dims ? { dimensions: DIMS } : {}) }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
        });
      // not every model takes `dimensions`; remember when it doesn't
      let r = await call(g.__nookEmbedDims !== false);
      if (!r.ok && g.__nookEmbedDims !== false && r.status >= 400 && r.status < 500) {
        g.__nookEmbedDims = false;
        r = await call(false);
      }
      if (!r.ok) {
        // search falls back to keywords; whoever runs the server needs to know why, and a model that refuses
        // outright (a 4xx) is set aside for an hour so the next candidate is tried
        const body = (await r.text().catch(() => "")).slice(0, 200);
        console.warn(`[nook] embedding with ${model} failed: HTTP ${r.status} ${body}`);
        if (opts.model === undefined) reportRoleFailure("embedding", model, r.status, body);
        return null;
      }
      const j = (await r.json()) as { data?: { index: number; embedding: number[] }[]; usage?: { prompt_tokens?: number; total_tokens?: number } };
      await recordUsage({ kind: "embed", model, inputTokens: j.usage?.prompt_tokens ?? j.usage?.total_tokens ?? 0, costUsd: null });
      const got = [...(j.data ?? [])].sort((a, b) => a.index - b.index).map((d) => d.embedding);
      if (got.length !== input.length) {
        console.warn(`[nook] embedding with ${model} returned ${got.length} vectors for ${input.length} texts`);
        return null;
      }
      vectors.push(...got);
    }
  } catch (e) {
    console.warn(`[nook] embedding with ${model} failed:`, e instanceof Error ? e.message : e);
    return null;
  }
  return { model, vectors };
}

export function cosine(a: number[], b: number[]): number {
  if (!a?.length || a.length !== b?.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
