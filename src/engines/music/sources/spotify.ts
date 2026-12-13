import { tr } from "@/i18n/translator";
/**
 * Spotify: no SDK, no auth. We only turn a pasted share URL into an embed URL;
 * the UI renders `<iframe src={embedUrl} allow="encrypted-media">` visibly.
 * Limitations: the embed plays 30 s previews unless the viewer is logged in to
 * Spotify in this browser; it cannot be routed into Web Audio, controlled
 * (play/pause/volume/next) or read for track titles without the iFrame API/SDK.
 */
import { Emitter, type MusicSource, type Track } from "../types";

// "collection/tracks" is your Liked Songs (only playable signed in, through the SDK)
const RE = /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album|track|artist|episode|show|collection)\/([A-Za-z0-9]+)/;

export function parseSpotifyUrl(input: string): { kind: string; id: string; embedUrl: string } | null {
  const m = RE.exec(input.trim());
  if (!m) {
    const uri = /^spotify:(playlist|album|track|artist|episode|show):([A-Za-z0-9]+)$/.exec(input.trim());
    if (!uri) return null;
    return { kind: uri[1], id: uri[2], embedUrl: toEmbed(uri[1], uri[2]) };
  }
  return { kind: m[1], id: m[2], embedUrl: toEmbed(m[1], m[2]) };
}

const toEmbed = (kind: string, id: string) => `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`;

export class SpotifySource implements MusicSource {
  readonly id = "spotify" as const;
  private track$ = new Emitter<Track | null>();
  private playing$ = new Emitter<boolean>();
  constructor(private getUrl: () => string) {}
  onTrack = this.track$.on;
  onPlaying = this.playing$.on;
  async load() {
    const p = parseSpotifyUrl(this.getUrl());
    if (!p) throw new Error("bad-spotify-url");
    this.track$.emit({ title: tr("music")("engine.spotifyPlayer"), artist: tr("music")("engine.playInEmbed"), url: p.embedUrl });
  }
  async play() {
    await this.load();
  }
  pause() {}
  next() {}
  prev() {}
  setVolume() {}
  dispose() {
    this.track$.clear();
    this.playing$.clear();
  }
}
