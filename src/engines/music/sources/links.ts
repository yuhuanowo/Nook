import { tr } from "@/i18n/translator";
/**
 * "Paste any music link": recognise the platform and how to play it with that
 * platform's own official player. Nothing is downloaded or re-routed — the
 * provider's player stays visible and plays its own audio (their terms require it).
 *
 *  youtube     youtube.com / youtu.be / music.youtube.com — videos and playlists (IFrame API, we control it)
 *  spotify     open.spotify.com — handled by the Spotify mini player (iFrame API)
 *  soundcloud  soundcloud.com/<artist>/<track|sets/…> (Widget API, we control it)
 *  apple       music.apple.com — official embed (full songs for signed-in subscribers, else previews)
 *  netease     music.163.com song / playlist / album — official outchain player (VIP / restricted songs won't play)
 */
import { parseSpotifyUrl } from "./spotify";

export type LinkPlatform = "youtube" | "spotify" | "soundcloud" | "apple" | "netease";

export interface MusicLink {
  platform: LinkPlatform;
  /** normalised link to store and to open on the platform */
  url: string;
  /** what to put in an iframe (youtube/spotify build their own players) */
  embedUrl: string;
  youtube?: { videoId?: string; listId?: string };
  /** taller embeds (playlists) need more room */
  height: number;
}

/** a platform's name in the room's language (YouTube, Spotify… and 網易雲音樂 in Chinese) */
export const platformName = (p: LinkPlatform) => tr("music")(`platforms.${p}`);

const ID = /^[A-Za-z0-9_-]{6,64}$/;

function asUrl(input: string): URL | null {
  const t = input.trim();
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    return null;
  }
}

export function parseMusicLink(input: string): MusicLink | null {
  const sp = parseSpotifyUrl(input);
  if (sp) return { platform: "spotify", url: `https://open.spotify.com/${sp.kind}/${sp.id}`, embedUrl: sp.embedUrl, height: 152 };
  const u = asUrl(input);
  if (!u) return null;
  const host = u.hostname.replace(/^(www|m)\./, "");

  if (host === "youtu.be" || host === "youtube.com" || host === "music.youtube.com" || host === "youtube-nocookie.com") {
    let videoId = host === "youtu.be" ? u.pathname.slice(1).split("/")[0] : (u.searchParams.get("v") ?? undefined);
    const m = /^\/(?:embed|shorts|live)\/([^/?#]+)/.exec(u.pathname);
    if (!videoId && m) videoId = m[1];
    const listId = u.searchParams.get("list") ?? undefined;
    const ok = (s?: string) => !!s && ID.test(s);
    if (!ok(videoId) && !ok(listId)) return null;
    const v = ok(videoId) ? videoId : undefined;
    const l = ok(listId) ? listId : undefined;
    const url = v ? `https://www.youtube.com/watch?v=${v}${l ? `&list=${l}` : ""}` : `https://www.youtube.com/playlist?list=${l}`;
    return { platform: "youtube", url, embedUrl: url, youtube: { videoId: v, listId: l }, height: 200 };
  }

  if (host === "soundcloud.com" || host === "on.soundcloud.com") {
    if (u.pathname.split("/").filter(Boolean).length < 1) return null;
    const clean = `https://soundcloud.com${u.pathname.replace(/\/$/, "")}`;
    const isSet = u.pathname.includes("/sets/");
    return {
      platform: "soundcloud",
      url: clean,
      embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(clean)}&color=%23ff5500&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&visual=false`,
      height: isSet ? 300 : 166,
    };
  }

  if (host === "music.apple.com" || host === "embed.music.apple.com") {
    if (!/^\/[a-z]{2}\/(album|playlist|song|station)\//.test(u.pathname)) return null;
    const url = `https://music.apple.com${u.pathname}${u.search}`;
    const isList = /\/(playlist|album)\//.test(u.pathname) && !u.searchParams.get("i");
    return { platform: "apple", url, embedUrl: `https://embed.music.apple.com${u.pathname}${u.search}`, height: isList ? 450 : 175 };
  }

  if (host === "music.163.com" || host === "y.music.163.com") {
    // links look like music.163.com/#/song?id=123 or music.163.com/song?id=123
    const path = (u.hash.startsWith("#/") ? u.hash.slice(1) : u.pathname + u.search).replace(/^\/m\//, "/");
    const m = /\/(song|playlist|album)\?(?:.*&)?id=(\d+)/.exec(path);
    if (!m) return null;
    const type = m[1] === "song" ? 2 : m[1] === "album" ? 1 : 0;
    const height = type === 2 ? 66 : 430;
    return {
      platform: "netease",
      url: `https://music.163.com/#/${m[1]}?id=${m[2]}`,
      embedUrl: `https://music.163.com/outchain/player?type=${type}&id=${m[2]}&auto=0&height=${height}`,
      height: height + 20,
    };
  }
  return null;
}
