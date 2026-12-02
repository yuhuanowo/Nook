/**
 * Curated live stations (Lofi Girl, https://www.youtube.com/@LofiGirl).
 * Video ids VERIFIED on 2026-12-02: each watch page reported isLiveNow=true,
 * playableInEmbed=true, and oEmbed returned the title below. Live ids can rotate,
 * so each station also has `fallbackIds`, and the player skips to the next
 * station on embed errors. Channel-level fallback (always current):
 *   https://www.youtube.com/embed/live_stream?channel=UCSJ4gkVC6NrvII8umztf0Ow
 *   https://www.youtube.com/@LofiGirl/live
 */
export interface YouTubeStation {
  id: string;
  name: string;
  videoId: string;
  fallbackIds?: string[];
}

export const LOFI_GIRL_CHANNEL_ID = "UCSJ4gkVC6NrvII8umztf0Ow";
export const LOFI_GIRL_LIVE_URL = "https://www.youtube.com/@LofiGirl/live";

export const YOUTUBE_STATIONS: YouTubeStation[] = [
  { id: "lofi", name: "Lofi Girl · lofi hip hop radio", videoId: "rFZHOHl-L8A" },
  { id: "sleep", name: "Lofi Girl · beats to sleep/chill to", videoId: "JD-kMIpDfnY", fallbackIds: ["VAlMDl00mYY"] },
  { id: "jazz", name: "Lofi Girl · jazz lofi radio", videoId: "E2vONfzoyRI", fallbackIds: ["A8jDx9TLMQc"] },
  { id: "rain", name: "Lofi Girl · sad lofi radio (rainy days)", videoId: "CwPCy1GLS38", fallbackIds: ["-OekvEFm1lo"] },
  { id: "piano", name: "Lofi Girl · relaxing piano radio", videoId: "N0snMcR6aaA" },
  { id: "synth", name: "Lofi Girl · synthwave radio", videoId: "4xDzrJKXOOY" },
];

export const DEFAULT_STATION_ID = "lofi";
