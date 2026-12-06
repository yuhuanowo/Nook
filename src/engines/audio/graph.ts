import { useBridge } from "../bridge/store";
import { HUB_RMS, NOISE_COLORS, renderNoise, type NoiseColor } from "./noise-algos";
import { NOISE_PROCESSOR_NAME, NOISE_WORKLET_SOURCE } from "./noise-worklet-source";
import { volumeCurve } from "./math";

export { HUB_RMS };

export interface AudioGraph {
  ctx: AudioContext;
  /** ambient recipes connect here (goes through the "window" lowpass) */
  ambientIn: GainNode;
  /** music engine connects here (not muffled) */
  musicIn: GainNode;
  master: GainNode;
  analyser: AnalyserNode;
  /** taps only the music (generated / library) for the players' level bars */
  musicAnalyser: AnalyserNode;
  /** the window lowpass + its makeup gain (exposed for debugging) */
  windowFilter: BiquadFilterNode;
  /** shared noise hubs (unity gain, RMS ~ HUB_RMS). Fed by a worklet or looped buffers. */
  noise: Record<NoiseColor, GainNode>;
  noiseMode: () => "pending" | "worklet" | "buffer";
}

const WINDOW_OPEN_HZ = 18000;
const WINDOW_CLOSED_HZ = 1200;

let graph: AudioGraph | null = null;
let windowGain: GainNode | null = null;
let mediaEl: HTMLAudioElement | null = null;
let mode: "pending" | "worklet" | "buffer" = "pending";
const listeners = new Set<(g: AudioGraph) => void>();

export function getAudioGraph(): AudioGraph | null {
  return graph;
}

/** Call `cb` once the graph exists (immediately if it already does). */
export function onAudioGraph(cb: (g: AudioGraph) => void): () => void {
  if (graph) cb(graph);
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export function setWindowOpen(open: boolean) {
  if (!graph || !windowGain) return;
  const t = graph.ctx.currentTime;
  graph.windowFilter.frequency.setTargetAtTime(open ? WINDOW_OPEN_HZ : WINDOW_CLOSED_HZ, t, 0.4);
  windowGain.gain.setTargetAtTime(open ? 1 : 0.8, t, 0.4);
}

export function setMasterVolume(v: number) {
  if (!graph) return;
  graph.master.gain.setTargetAtTime(volumeCurve(v), graph.ctx.currentTime, 0.08);
}

let levelBuf: Float32Array<ArrayBuffer> | null = null;
/** RMS level (0..~1) of the final output. */
let spectrumBuf: Uint8Array<ArrayBuffer> | null = null;
/**
 * The music's spectrum folded into `bars` bands on a roughly logarithmic scale
 * (bass gets fewer bins, like the ear), each 0..1. Null before audio starts.
 */
export function getMusicBars(bars: number): number[] | null {
  if (!graph) return null;
  const a = graph.musicAnalyser;
  if (!spectrumBuf || spectrumBuf.length !== a.frequencyBinCount) spectrumBuf = new Uint8Array(a.frequencyBinCount);
  a.getByteFrequencyData(spectrumBuf);
  // lo-fi music lives below ~5 kHz (it's low-passed): spread the bars over that range,
  // log-spaced from the bass up, and lift the quieter upper bands so every bar moves
  const top = Math.min(spectrumBuf.length, Math.round((5500 / (a.context.sampleRate / 2)) * spectrumBuf.length));
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const lo = Math.max(1, Math.floor(Math.pow(top, i / bars)));
    const hi = Math.max(lo + 1, Math.floor(Math.pow(top, (i + 1) / bars)));
    let peak = 0;
    for (let j = lo; j < hi && j < top; j++) peak = Math.max(peak, spectrumBuf[j]);
    out.push(Math.min(1, (peak / 255) * (1 + (i / Math.max(1, bars - 1)) * 0.6)));
  }
  return out;
}

export function getLevel(): number {
  if (!graph) return 0;
  const a = graph.analyser;
  if (!levelBuf || levelBuf.length !== a.fftSize) levelBuf = new Float32Array(a.fftSize);
  a.getFloatTimeDomainData(levelBuf);
  let s = 0;
  for (let i = 0; i < levelBuf.length; i++) s += levelBuf[i] * levelBuf[i];
  return Math.sqrt(s / levelBuf.length);
}

function resumeIfNeeded() {
  if (!graph) return;
  const ctx = graph.ctx;
  if (ctx.state !== "running") ctx.resume().catch(() => {});
  if (mediaEl && mediaEl.paused) mediaEl.play().catch(() => {});
}

async function startNoise(g: AudioGraph) {
  const ctx = g.ctx;
  try {
    if (!ctx.audioWorklet || typeof AudioWorkletNode === "undefined") throw new Error("no worklet");
    const url = URL.createObjectURL(new Blob([NOISE_WORKLET_SOURCE], { type: "application/javascript" }));
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const node = new AudioWorkletNode(ctx, NOISE_PROCESSOR_NAME, {
      numberOfInputs: 0,
      numberOfOutputs: 3,
      outputChannelCount: [1, 1, 1],
    });
    NOISE_COLORS.forEach((c, i) => node.connect(g.noise[c], i));
    mode = "worklet";
  } catch {
    for (const c of NOISE_COLORS) {
      const data = renderNoise(c, 8, ctx.sampleRate);
      const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(g.noise[c]);
      src.start();
    }
    mode = "buffer";
  }
}

/* Media Session (metadata, actions) is owned by features/music/nowPlaying.ts. */

function build(): AudioGraph {
  const AC: typeof AudioContext =
    window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC({ latencyHint: "playback" });
  const st = useBridge.getState();

  const ambientIn = ctx.createGain();
  const wf = ctx.createBiquadFilter();
  wf.type = "lowpass";
  wf.Q.value = 0;
  wf.frequency.value = st.windowOpen ? WINDOW_OPEN_HZ : WINDOW_CLOSED_HZ;
  windowGain = ctx.createGain();
  windowGain.gain.value = st.windowOpen ? 1 : 0.8;
  const musicIn = ctx.createGain();
  const master = ctx.createGain();
  master.gain.value = volumeCurve(st.masterVolume);

  ambientIn.connect(wf).connect(windowGain).connect(master);
  musicIn.connect(master);
  const musicAnalyser = ctx.createAnalyser();
  musicAnalyser.fftSize = 256;
  musicAnalyser.smoothingTimeConstant = 0.72;
  musicIn.connect(musicAnalyser);

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.004;
  limiter.release.value = 0.25;
  master.connect(limiter).connect(ctx.destination);

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.8;
  limiter.connect(analyser);

  // Hidden <audio> fed by a MediaStream keeps the tab "playing" for the OS media
  // session / background audio. It is a -40 dB tap so it is not heard twice.
  const msd = ctx.createMediaStreamDestination();
  const tap = ctx.createGain();
  tap.gain.value = 0.01;
  limiter.connect(tap).connect(msd);
  const el = document.createElement("audio");
  el.srcObject = msd.stream;
  el.setAttribute("playsinline", "");
  el.style.display = "none";
  document.body.appendChild(el);
  mediaEl = el;

  const noise = {} as Record<NoiseColor, GainNode>;
  for (const c of NOISE_COLORS) noise[c] = ctx.createGain();

  const g: AudioGraph = {
    ctx,
    ambientIn,
    musicIn,
    master,
    analyser,
    musicAnalyser,
    windowFilter: wf,
    noise,
    noiseMode: () => mode,
  };
  graph = g;
  void startNoise(g);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") resumeIfNeeded();
  });
  for (const ev of ["pointerdown", "keydown", "touchend"]) {
    window.addEventListener(ev, resumeIfNeeded, { passive: true });
  }
  ctx.addEventListener("statechange", () => {
    if (ctx.state === "interrupted") resumeIfNeeded();
  });
  return g;
}

/** Call from a user gesture. Creates the context once; later calls just resume it. */
export function unlockAudio(): AudioGraph | null {
  if (typeof window === "undefined") return null;
  const fresh = !graph;
  if (!graph) {
    try {
      build();
    } catch {
      return null;
    }
  }
  const g = graph!;
  g.ctx.resume().catch(() => {});
  mediaEl?.play().catch(() => {});
  if (fresh) for (const l of [...listeners]) l(g);
  return g;
}

// dev-only handle for automated checks (measure what actually reaches the speakers)
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") (window as unknown as { __nookGraph: () => AudioGraph | null }).__nookGraph = getAudioGraph;
