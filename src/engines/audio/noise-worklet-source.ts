import { NOISE_GAIN } from "./noise-algos";

/**
 * AudioWorklet processor source, served at NOISE_WORKLET_URL by src/app/audio/noise-worklet.js/route.ts (same origin,
 * so the Content-Security-Policy allows it). Three mono outputs: white, pink, brown.
 * Must stay numerically identical to `noiseFrame` in ./noise-algos.ts (tested).
 */
export const NOISE_PROCESSOR_NAME = "nook-noise";
export const NOISE_WORKLET_URL = "/audio/noise-worklet.js";

export const NOISE_WORKLET_SOURCE = `
class NookNoise extends AudioWorkletProcessor {
  constructor() {
    super();
    this.b0 = 0; this.b1 = 0; this.b2 = 0; this.b3 = 0; this.b4 = 0; this.b5 = 0; this.b6 = 0; this.brown = 0;
  }
  process(inputs, outputs) {
    const white = outputs[0][0], pinkOut = outputs[1][0], brownOut = outputs[2][0];
    const n = white.length;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      this.b0 = 0.99886 * this.b0 + w * 0.0555179;
      this.b1 = 0.99332 * this.b1 + w * 0.0750759;
      this.b2 = 0.969 * this.b2 + w * 0.153852;
      this.b3 = 0.8665 * this.b3 + w * 0.3104856;
      this.b4 = 0.55 * this.b4 + w * 0.5329522;
      this.b5 = -0.7616 * this.b5 - w * 0.016898;
      const pink = (this.b0 + this.b1 + this.b2 + this.b3 + this.b4 + this.b5 + this.b6 + w * 0.5362) * 0.11;
      this.b6 = w * 0.115926;
      this.brown = (this.brown + 0.02 * w) / 1.02;
      white[i] = w * ${NOISE_GAIN.white};
      pinkOut[i] = pink * ${NOISE_GAIN.pink};
      brownOut[i] = this.brown * ${NOISE_GAIN.brown * 3.5};
    }
    return true;
  }
}
registerProcessor("${NOISE_PROCESSOR_NAME}", NookNoise);
`;
