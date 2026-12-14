import { z } from "zod";

const query = z.string().trim().min(1).max(48).regex(/^[A-Za-z][A-Za-z' -]*$/);

interface Entry {
  word: string;
  phonetic?: string;
  phonetics?: { text?: string }[];
  meanings?: { partOfSpeech: string; definitions: { definition: string }[] }[];
}

/** An English word's phonetic and first meanings, for the 單字卡 widget's 查字典. Data: Free Dictionary API (dictionaryapi.dev). */
export async function GET(request: Request) {
  const q = query.safeParse(new URL(request.url).searchParams.get("word") ?? "");
  if (!q.success) return Response.json({ error: "invalid word" }, { status: 400 });
  let res: Response;
  try {
    res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(q.data.toLowerCase())}`, {
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    return Response.json({ error: "dictionary unreachable" }, { status: 502 });
  }
  if (res.status === 404) return Response.json({ error: "not found" }, { status: 404 });
  if (!res.ok) return Response.json({ error: "dictionary error" }, { status: 502 });
  const e = ((await res.json()) as Entry[])[0];
  const phonetic = e?.phonetic ?? e?.phonetics?.find((p) => p.text)?.text ?? "";
  const meanings = (e?.meanings ?? [])
    .slice(0, 2)
    .map((m) => ({ pos: m.partOfSpeech, def: m.definitions[0]?.definition ?? "" }))
    .filter((m) => m.def);
  if (!e || !meanings.length) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ word: e.word, phonetic, meanings }, { headers: { "Cache-Control": "public, max-age=86400" } });
}
