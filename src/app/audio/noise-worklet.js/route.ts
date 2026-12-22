import { NOISE_WORKLET_SOURCE } from "@/engines/audio/noise-worklet-source";

/**
 * The noise generator the audio engine runs on its own thread (AudioWorklet), served from this origin. It used to be
 * loaded from a blob: URL, which the Content-Security-Policy's script-src (rightly) refuses, so every visitor fell
 * back to looped noise buffers. Static: the same text for every request, prerendered at build.
 */
export function GET() {
  return new Response(NOISE_WORKLET_SOURCE, {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" },
  });
}
