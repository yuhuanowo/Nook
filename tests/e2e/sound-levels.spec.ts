import { expect, test } from "./fixtures";
import { openRoom } from "./helpers";

type Graph = { ctx: AudioContext; analyser: AnalyserNode };
type N = { __nook: { bridge: { getState: () => { setMix: (m: Record<string, number>) => void; setSoundOn: (b: boolean) => void } }; audio: () => Graph | null } };

// what each sound measures over 4 s alone at 70 % (through the room's closed-window filter, like every ambient
// sound): it is heard (its loudest ~40 ms, about a third of what it measures — sparse sounds such as strokes with
// pauses average low by chance), never clips, and sits where it should (a pencil high, a train low)
const SOUNDS: { id: string; loudest: number; centre: [number, number] }[] = [
  { id: "pencil", loudest: 0.0008, centre: [500, 8000] },
  { id: "clock", loudest: 0.004, centre: [600, 6000] },
  { id: "library", loudest: 0.006, centre: [20, 800] },
  { id: "city", loudest: 0.012, centre: [40, 800] },
  { id: "train", loudest: 0.025, centre: [20, 400] },
  { id: "fan", loudest: 0.018, centre: [20, 800] },
];

test.use({ launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] } });

test("the new sounds play: each is heard, never clips, and sounds like itself", async ({ page }) => {
  test.setTimeout(SOUNDS.length * 8000 + 30_000); // each sound is listened to for ~6.5 s
  await openRoom(page);
  await page.mouse.click(5, 5); // a gesture, so the audio context may start
  for (const s of SOUNDS) {
    const m = await page.evaluate(async (id) => {
      const n = (window as unknown as N).__nook;
      n.bridge.getState().setMix({ [id]: 0.7 });
      n.bridge.getState().setSoundOn(true);
      await new Promise((r) => setTimeout(r, 1500)); // fade in
      const g = n.audio()!;
      const a = g.analyser;
      const buf = new Float32Array(a.fftSize);
      const spec = new Float32Array(a.frequencyBinCount);
      let sum = 0;
      let count = 0;
      let peak = 0;
      let loudest = 0; // the loudest ~40 ms: sparse sounds (strokes with pauses) average low by chance, this does not
      let num = 0;
      let den = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < 4000) {
        a.getFloatTimeDomainData(buf);
        let win = 0;
        for (const x of buf) {
          sum += x * x;
          win += x * x;
          peak = Math.max(peak, Math.abs(x));
        }
        loudest = Math.max(loudest, Math.sqrt(win / buf.length));
        count += buf.length;
        a.getFloatFrequencyData(spec);
        spec.forEach((db, i) => {
          const p = Math.pow(10, db / 10);
          num += p * ((i * g.ctx.sampleRate) / a.fftSize);
          den += p;
        });
        await new Promise((r) => setTimeout(r, 50));
      }
      n.bridge.getState().setSoundOn(false);
      await new Promise((r) => setTimeout(r, 800));
      return { rms: Math.sqrt(sum / count), loudest, peak, centre: num / den, state: g.ctx.state };
    }, s.id);
    console.log(s.id, JSON.stringify(m));
    expect(m.state).toBe("running");
    expect(m.loudest, `${s.id} is heard`).toBeGreaterThan(s.loudest);
    expect(m.peak, `${s.id} never clips`).toBeLessThan(0.98);
    expect(m.centre, `${s.id}'s spectral centre`).toBeGreaterThan(s.centre[0]);
    expect(m.centre, `${s.id}'s spectral centre`).toBeLessThan(s.centre[1]);
  }
});

test("the noise comes from the audio thread, not the fallback loops (the CSP allows the worklet)", async ({ page }) => {
  await openRoom(page);
  await page.mouse.click(5, 5);
  const mode = await page.evaluate(async () => {
    const n = (window as unknown as N).__nook;
    n.bridge.getState().setMix({ rain: 0.6 });
    n.bridge.getState().setSoundOn(true);
    for (let i = 0; i < 40; i++) {
      const g = n.audio() as (Graph & { noiseMode?: () => string }) | null;
      const m = g?.noiseMode?.();
      if (m && m !== "pending") return m;
      await new Promise((r) => setTimeout(r, 100));
    }
    return "never";
  });
  expect(mode).toBe("worklet");
});
