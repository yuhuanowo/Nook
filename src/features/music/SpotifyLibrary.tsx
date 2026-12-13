"use client";

import { useEffect, useState } from "react";
import { Heart, ListMusic, Search } from "lucide-react";
import { Button, Input, Skeleton, cn } from "@yuhuanowo/yunui";
import { useMusic } from "@/engines/music";
import { parseSpotifyUrl } from "@/engines/music/sources/spotify";
import { spotifyApi, spotifyMissingScopes, startSpotifyLogin } from "./spotify-auth";
import { refreshCache, useCacheValue } from "@/lib/cache";
import { useTranslations } from "next-intl";
import { tr } from "@/i18n/translator";

/** Something you can start: a playlist, album, track… or your Liked Songs. */
interface Item {
  kind: "playlist" | "album" | "track" | "artist" | "collection";
  id: string;
  name: string;
  sub: string;
  image?: string;
}

const url = (i: Pick<Item, "kind" | "id">) => `https://open.spotify.com/${i.kind}/${i.id}`;
const img = (images?: { url: string }[] | null) => images?.[images.length > 1 ? images.length - 2 : 0]?.url;
const artists = (a?: { name: string }[]) => (a ?? []).map((x) => x.name).join(tr("music")("media.artistJoiner"));

type Playlist = { id: string; name: string; images?: { url: string }[] | null; owner?: { display_name?: string }; tracks?: { total?: number }; items?: { total?: number } } | null;
type Album = { id: string; name: string; images?: { url: string }[]; artists?: { name: string }[] } | null;
type Track = { id: string; name: string; artists?: { name: string }[]; album?: { images?: { url: string }[] } } | null;

async function get<T>(path: string): Promise<T | null> {
  const r = await spotifyApi(path).catch(() => null);
  return r?.ok ? ((await r.json()) as T) : null;
}

const fromPlaylist = (p: NonNullable<Playlist>): Item => {
  const n = p.tracks?.total ?? p.items?.total;
  return { kind: "playlist", id: p.id, name: p.name, sub: [p.owner?.display_name, n != null ? tr("music")("media.tracksCount", { n }) : null].filter(Boolean).join(" · "), image: img(p.images) };
};

/**
 * The Spotify tab of the music panel (signed in): your Liked Songs and playlists, what you
 * played lately, and search. A press plays it here, in Nook's own Spotify player.
 */
export function SpotifyLibrary() {
  const tt = useTranslations("music");
  // last time's library at once; a fresh copy replaces it when Spotify answers
  const lib = useCacheValue<{ liked: number; lists: Item[]; recent: Item[] }>("spotify.library") ?? null;
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Item[] | null>(null);
  const missing = spotifyMissingScopes().filter((s) => s.startsWith("playlist-") || s === "user-read-recently-played");

  useEffect(() => {
    void refreshCache("spotify.library", async () => {
      const [liked, lists, recent] = await Promise.all([
        get<{ total: number }>("/me/tracks?limit=1"),
        get<{ items: Playlist[] }>("/me/playlists?limit=50"),
        get<{ items: { track: Track; context?: { type: string; uri: string } | null }[] }>("/me/player/recently-played?limit=30"),
      ]);
      // lately: the lists you played from (each once), else the track itself
      const seen = new Set<string>();
      const lately: Item[] = [];
      for (const r of recent?.items ?? []) {
        const t = r.track;
        if (!t) continue;
        const ctx = r.context?.uri.split(":");
        const it: Item =
          ctx && (ctx[1] === "playlist" || ctx[1] === "album")
            ? {
                kind: ctx[1],
                id: ctx[2],
                name: t.name,
                sub: ctx[1] === "album" ? tr("music")("media.fromAlbum", { artists: artists(t.artists) }) : tr("music")("media.fromPlaylist", { artists: artists(t.artists) }),
                image: img(t.album?.images),
              }
            : { kind: "track", id: t.id, name: t.name, sub: artists(t.artists), image: img(t.album?.images) };
        const k = `${it.kind}:${it.id}`;
        if (seen.has(k)) continue;
        seen.add(k);
        lately.push(it);
        if (lately.length >= 6) break;
      }
      // nothing came back at all (offline, signed out): keep what was shown
      if (!liked && !lists && !recent) return undefined;
      return { liked: liked?.total ?? 0, lists: (lists?.items ?? []).filter((p): p is NonNullable<Playlist> => !!p).map(fromPlaylist), recent: lately };
    });
  }, []);

  // search as you type (a short pause first)
  useEffect(() => {
    const term = q.trim();
    if (!term) return;
    let alive = true;
    const t = window.setTimeout(async () => {
      const r = await get<{ playlists?: { items: Playlist[] }; albums?: { items: Album[] }; tracks?: { items: Track[] } }>(`/search?type=playlist,album,track&limit=5&q=${encodeURIComponent(term)}`);
      if (!alive) return;
      setFound([
        ...(r?.tracks?.items ?? [])
          .filter((x): x is NonNullable<Track> => !!x)
          .map((t): Item => ({ kind: "track", id: t.id, name: t.name, sub: tr("music")("media.track", { artists: artists(t.artists) }), image: img(t.album?.images) })),
        ...(r?.albums?.items ?? [])
          .filter((x): x is NonNullable<Album> => !!x)
          .map((a): Item => ({ kind: "album", id: a.id, name: a.name, sub: tr("music")("media.albumLine", { artists: artists(a.artists) }), image: img(a.images) })),
        ...(r?.playlists?.items ?? []).filter((x): x is NonNullable<Playlist> => !!x).map((p) => ({ ...fromPlaylist(p), sub: tr("music")("media.playlist", { sub: fromPlaylist(p).sub }) })),
      ]);
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [q]);

  const searching = q.trim().length > 0;
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            if (!e.target.value.trim()) setFound(null);
          }}
          placeholder={tt("media.searchPlaceholder")}
          aria-label={tt("media.searchLabel")}
          className="pl-9"
        />
      </div>

      {missing.length > 0 && !searching && (
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground">
          <span className="flex-1">{tt("media.needScope")}</span>
          <Button size="sm" variant="secondary" onClick={() => void startSpotifyLogin(location.pathname)}>
            {tt("media.reconnect")}
          </Button>
        </div>
      )}

      {searching ? (
        <Section title={tt("media.results")}>{found === null ? <Loading /> : found.length === 0 ? <Empty>{tt("media.notFound", { q: q.trim() })}</Empty> : <Rows items={found} />}</Section>
      ) : !lib ? (
        <Loading />
      ) : (
        <>
          {lib.recent.length > 0 && (
            <Section title={tt("media.recent")}>
              <Rows items={lib.recent} />
            </Section>
          )}
          <Section title={tt("media.yourMusic")}>
            <Rows items={[{ kind: "collection", id: "tracks", name: tt("media.likedSongs"), sub: lib.liked ? tt("media.tracksCount", { n: lib.liked }) : tt("media.likeHint") }, ...lib.lists]} />
            {lib.lists.length === 0 && missing.length === 0 && <Empty>{tt("media.noPlaylists")}</Empty>}
          </Section>
        </>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4">
      <h3 className="mb-1 px-1.5 text-xs font-medium text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Loading() {
  const tt = useTranslations("music");
  return (
    <div className="mt-3 space-y-2" aria-busy aria-label={tt("media.loading")}>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-11 rounded-xl" />
      ))}
    </div>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="px-1.5 py-3 text-sm text-muted-foreground">{children}</p>;

function Rows({ items }: { items: Item[] }) {
  const tt = useTranslations("music");
  const playing = useMusic((s) => (s.source === "spotify" ? s.spotifyUrl : ""));
  const now = parseSpotifyUrl(playing);
  return (
    <ul className="max-h-72 space-y-0.5 overflow-y-auto">
      {items.map((i) => {
        const on = now?.kind === i.kind && now.id === i.id;
        return (
          <li key={`${i.kind}:${i.id}`}>
            <Button
              variant="ghost"
              onClick={() => void useMusic.getState().playLink(url(i))}
              className={cn("h-auto w-full justify-start gap-2.5 rounded-xl px-1.5 py-1.5 text-left font-normal", on && "bg-foreground/5")}
              aria-current={on || undefined}
            >
              <span
                className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-foreground/10 bg-cover bg-center"
                style={i.image ? { backgroundImage: `url(${i.image})` } : i.kind === "collection" ? { background: "linear-gradient(135deg,#4f2bd8,#8fd7c4)" } : undefined}
              >
                {!i.image && (i.kind === "collection" ? <Heart className="size-4 fill-white text-white" /> : <ListMusic className="size-4 text-muted-foreground" />)}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-sm", on && "text-[var(--nook-accent)]")}>{i.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {i.sub}
                  {on && tt("media.nowTag")}
                </span>
              </span>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
