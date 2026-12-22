import { useMusic } from "@/engines/music";

let fixed: boolean | undefined;

/** iPhone and iPad keep a player's loudness to the side buttons: a page that sets `volume` there reads back 1. */
function volumeIsFixed() {
  if (typeof document === "undefined") return false;
  if (fixed === undefined) {
    const probe = document.createElement("audio");
    probe.volume = 0.5;
    fixed = probe.volume !== 0.5;
  }
  return fixed;
}

/**
 * Whether the music volume can't be set here. What Nook plays itself (generated, the room's own tracks) goes
 * through Web Audio, which works everywhere; a player in a frame (YouTube, SoundCloud, Spotify) sets its own
 * element's volume, which iPhone and iPad ignore. The slider would move and change nothing, so it steps aside.
 */
export function useFixedVolume() {
  const framed = useMusic((s) => s.source !== "generative" && s.source !== "library");
  return framed && volumeIsFixed();
}
