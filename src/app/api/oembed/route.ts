/**
 * Title + thumbnail for a pasted music link (YouTube, SoundCloud and Spotify
 * oEmbed don't all allow browser CORS). Only these three hosts are ever fetched.
 */
import { ipLimit } from "@/lib/http/ip-limit";

const limit = ipLimit(60, 60_000);
const PROVIDERS: { test: RegExp; endpoint: (u: string) => string }[] = [
  {
    test: /^https:\/\/(www\.|music\.)?youtube\.com\/|^https:\/\/youtu\.be\//,
    endpoint: (u) => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u.replace("music.youtube.com", "www.youtube.com"))}`,
  },
  { test: /^https:\/\/soundcloud\.com\//, endpoint: (u) => `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(u)}` },
  { test: /^https:\/\/open\.spotify\.com\//, endpoint: (u) => `https://open.spotify.com/oembed?url=${encodeURIComponent(u)}` },
];

export async function GET(req: Request) {
  const limited = await limit(req);
  if (limited) return limited;
  const url = new URL(req.url).searchParams.get("url") ?? "";
  const p = PROVIDERS.find((x) => x.test.test(url));
  if (!p || url.length > 500) return Response.json({ error: "unsupported" }, { status: 400 });
  try {
    const r = await fetch(p.endpoint(url), { signal: AbortSignal.timeout(5000), next: { revalidate: 86_400 } });
    if (!r.ok) return Response.json({ error: "not-found" }, { status: 404 });
    const j = (await r.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
    return Response.json(
      { title: j.title?.slice(0, 200) ?? null, author: j.author_name?.slice(0, 100) ?? null, thumbnail: j.thumbnail_url ?? null },
      { headers: { "cache-control": "public, max-age=86400" } },
    );
  } catch {
    return Response.json({ error: "unreachable" }, { status: 502 });
  }
}
