import type { Mood } from "../../types";
import { mulberry32 } from "./theory";

/** Two colours per style: the cover's gradient (and the system player's artwork). */
const PALETTE: Record<Mood, [string, string]> = {
  chill: ["#3b3256", "#c27a5a"],
  jazzy: ["#14213d", "#c98b2c"],
  sleepy: ["#1d2340", "#7a6fb0"],
  piano: ["#2b2b33", "#bfb6a8"],
  ambient: ["#0f2a33", "#4fa3a5"],
  bossa: ["#2f4f3a", "#e3a857"],
  chiptune: ["#1b1035", "#e2407e"],
};

const cache = new Map<string, string>();

/**
 * A cover for a generated song, drawn from its seed: the style's gradient and
 * a skyline of pixel bars. Same song → same picture. Used in the panel, the
 * floating player and the system's Now Playing (lock screen, Control Center).
 */
export function songCover(mood: Mood, seed: number): string | undefined {
  if (typeof document === "undefined") return undefined;
  const key = `${mood}:${seed}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return undefined;
  const [a, b] = PALETTE[mood];
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const grad = g.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, a);
  grad.addColorStop(1, b);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  // a sun or moon
  g.fillStyle = "rgba(255,255,255,0.18)";
  g.beginPath();
  g.arc(60 + rng() * 140, 50 + rng() * 50, 20 + rng() * 18, 0, Math.PI * 2);
  g.fill();
  // pixel bars, like a skyline or an equaliser frozen mid-beat
  const cell = 16;
  for (let x = 0; x < size; x += cell) {
    const h = Math.floor((0.15 + rng() * 0.5) * (size / cell)) * cell;
    g.fillStyle = `rgba(255,255,255,${0.1 + rng() * 0.16})`;
    g.fillRect(x + 2, size - h, cell - 4, h);
  }
  const url = c.toDataURL("image/png");
  cache.set(key, url);
  return url;
}
