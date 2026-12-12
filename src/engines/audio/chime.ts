import { ping } from "./kit";
import type { AudioGraph } from "./graph";

/** How the end of a session sounds (設定 → 計時器 → 提示音). "none" is silent; alarms always ring. */
export type ChimeVoice = "bell" | "marimba" | "glass" | "none";
export const CHIME_VOICES: { id: ChimeVoice; name: string; note: string }[] = [
  { id: "bell", name: "鈴", note: "亮亮的小鐘" },
  { id: "marimba", name: "木琴", note: "圓圓的木頭聲" },
  { id: "glass", name: "玻璃", note: "很輕、拖得長" },
  { id: "none", name: "不響", note: "只有畫面提示" },
];

/** Soft synthesised chime. focus-end: gentle falling fourth; break-end: bright rising triad. */
export function playChime(g: AudioGraph, kind: "focus-end" | "break-end" | "alarm", voice: ChimeVoice = "bell") {
  if (voice === "none" && kind !== "alarm") return;
  const { ctx } = g;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  const out = ctx.createGain();
  out.gain.value = 0.5;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 5500;
  out.connect(lp).connect(g.master);
  const notes =
    kind === "focus-end"
      ? [
          [784, 0],
          [587.3, 0.28],
        ]
      : kind === "break-end"
        ? [
            [523.3, 0],
            [659.3, 0.16],
            [784, 0.32],
          ]
        : // alarm: a music-box phrase, rising then settling — wakes without a jolt
          [
            [659.3, 0],
            [784, 0.22],
            [987.8, 0.44],
            [1318.5, 0.66],
            [987.8, 1.1],
            [784, 1.32],
          ];
  const t0 = ctx.currentTime + 0.05;
  for (const [f, dt] of notes) {
    const t = t0 + dt;
    if (voice === "marimba") {
      // a struck wooden bar: low and round, the 4th partial gone almost at once
      ping(ctx, t, f / 2, 0.9, 0.34, out, 0.003);
      ping(ctx, t, f * 2, 0.18, 0.08, out, 0.002);
      ping(ctx, t, f / 2 * 3.93, 0.06, 0.04, out, 0.001);
    } else if (voice === "glass") {
      // a rubbed glass: nearly pure, slow to fade
      ping(ctx, t, f * 2, 3.2, 0.16, out, 0.02);
      ping(ctx, t, f * 4.01, 1.4, 0.03, out, 0.02);
    } else {
      ping(ctx, t, f, 2.2, 0.28, out, 0.006);
      ping(ctx, t, f * 2.01, 1.2, 0.09, out, 0.004);
      ping(ctx, t, f * 2.76, 0.6, 0.05, out, 0.003);
      ping(ctx, t, f * 5.4, 0.25, 0.015, out, 0.002);
    }
  }
  setTimeout(() => {
    out.disconnect();
    lp.disconnect();
  }, 4500);
}
