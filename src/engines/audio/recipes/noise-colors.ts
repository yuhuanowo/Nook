import type { AudioGraph } from "../graph";
import { biquad, createBag, feed, gain, widen, type Recipe } from "../kit";
import type { NoiseColor } from "../noise-algos";

function colorRecipe(color: NoiseColor, level: number, lowpassHz: number) {
  return (g: AudioGraph): Recipe => {
    const ctx = g.ctx;
    const bag = createBag();
    const output = bag.track(ctx.createGain());
    const lp = biquad(ctx, bag, "lowpass", lowpassHz, 0.5);
    const body = gain(ctx, bag, level);
    feed(g, bag, color, lp);
    lp.connect(body);
    widen(ctx, bag, body, output, 0.85);
    return {
      output,
      // a touch darker at low settings, never harsh
      setIntensity: (v) => lp.frequency.setTargetAtTime(lowpassHz * (0.6 + 0.4 * v), ctx.currentTime, 0.3),
      dispose: () => bag.dispose(),
    };
  };
}
export const white = colorRecipe("white", 0.45, 9000);
export const pink = colorRecipe("pink", 0.7, 14000);
export const brown = colorRecipe("brown", 0.8, 8000);
