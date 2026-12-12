"use client";

import { useEffect } from "react";
import { timerEvents } from "../../features/timer/store";
import { bridgeEvents, useBridge, type BridgeState } from "../bridge/store";
import { SOUND_IDS, type SoundId } from "../bridge/types";
import { playChime } from "./chime";
import { getAudioGraph, onAudioGraph, setMasterVolume, setWindowOpen, unlockAudio, type AudioGraph } from "./graph";
import { rampTo, type Recipe } from "./kit";
import { clamp01, effectiveRain, rand, thunderCoupled, thunderDelay, thunderSliderDelay, volumeCurve } from "./math";
import { RECIPES } from "./recipes";

const FADE_S = 0.25;
const DISPOSE_AFTER_MS = 30_000;
const COUPLED_THUNDER_LEVEL = 0.6;

interface Entry {
  recipe: Recipe;
  fader: GainNode;
  silentSince: number | null;
}

interface Target {
  volume: number; // slider-space 0..1 (curve applied on the fader)
  intensity: number;
}

/** Pure: what each sound should be doing for the given store state. */
export function computeTargets(s: BridgeState, thunderBoost = false): { targets: Partial<Record<SoundId, Target>>; coupled: boolean } {
  const targets: Partial<Record<SoundId, Target>> = {};
  const precip = s.syncMode === "locked" ? s.locked.precip : s.weather?.precip;
  const rain = effectiveRain(s.mix.rain ?? 0, precip, s.followWeatherSound);
  const coupled = s.soundOn && thunderCoupled(rain, precip?.kind);
  for (const id of SOUND_IDS) {
    let v = s.soundOn ? clamp01(s.mix[id] ?? 0) : 0;
    if (id === "rain") v = s.soundOn ? rain : 0;
    if (id === "thunder" && s.soundOn && (coupled || thunderBoost)) v = Math.max(v, COUPLED_THUNDER_LEVEL);
    targets[id] = { volume: v, intensity: v };
  }
  return { targets, coupled };
}

export function startAudioEngine(): () => void {
  if (typeof window === "undefined") return () => {};
  const entries = new Map<SoundId, Entry>();
  let graph: AudioGraph | null = null;
  let thunderBoostUntil = 0;
  let thunderTimer: ReturnType<typeof setTimeout> | undefined;
  let selfEmit = false;
  let lastChime = 0;

  const ensure = (id: SoundId): Entry | null => {
    if (!graph) return null;
    let e = entries.get(id);
    if (!e) {
      const fader = graph.ctx.createGain();
      fader.gain.value = 0;
      const recipe = RECIPES[id](graph);
      recipe.output.connect(fader).connect(graph.ambientIn);
      e = { recipe, fader, silentSince: null };
      entries.set(id, e);
    }
    return e;
  };

  const apply = () => {
    if (!graph) return;
    const s = useBridge.getState();
    setWindowOpen(s.windowOpen);
    setMasterVolume(s.masterVolume);
    const { targets } = computeTargets(s, Date.now() < thunderBoostUntil);
    for (const id of SOUND_IDS) {
      const t = targets[id]!;
      let e = entries.get(id);
      if (t.volume > 0.001) e = ensure(id) ?? undefined;
      if (!e) continue;
      e.recipe.setIntensity(t.intensity);
      rampTo(e.fader.gain, volumeCurve(t.volume), graph.ctx, FADE_S);
      if (t.volume > 0.001) e.silentSince = null;
      else e.silentSince ??= Date.now();
    }
  };

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [id, e] of entries) {
      if (e.silentSince !== null && now - e.silentSince > DISPOSE_AFTER_MS) {
        e.recipe.dispose();
        e.recipe.output.disconnect();
        e.fader.disconnect();
        entries.delete(id);
      }
    }
  }, 5000);

  const playThunder = (strength: number) => {
    if (!graph) return;
    thunderBoostUntil = Date.now() + 15_000;
    apply();
    ensure("thunder")?.recipe.trigger?.(strength);
  };

  const scheduleThunder = () => {
    clearTimeout(thunderTimer);
    const s = useBridge.getState();
    const { coupled } = computeTargets(s);
    const slider = s.soundOn ? clamp01(s.mix.thunder ?? 0) : 0;
    let delay = 5000;
    if (graph && (coupled || slider > 0.02)) {
      delay = (coupled ? thunderDelay(Math.random()) : thunderSliderDelay(slider, Math.random())) * 1000;
    }
    const active = delay !== 5000;
    thunderTimer = setTimeout(() => {
      if (active && graph && useBridge.getState().soundOn) {
        const strength = rand(0.4, 1);
        playThunder(strength);
        selfEmit = true;
        try {
          bridgeEvents.emit({ type: "thunder", strength });
        } finally {
          selfEmit = false;
        }
      }
      scheduleThunder();
    }, delay);
  };

  const chime = (kind: "focus-end" | "break-end" | "alarm") => {
    const now = Date.now();
    if (kind !== "alarm" && now - lastChime < 1500) return; // timer + bridge event for the same completion
    lastChime = now;
    const g = getAudioGraph();
    if (g) playChime(g, kind, useBridge.getState().chimeVoice);
  };

  const offGraph = onAudioGraph((g) => {
    graph = g;
    apply();
    scheduleThunder();
  });
  const offStore = useBridge.subscribe(() => apply());
  const offBridge = bridgeEvents.on((e) => {
    if (e.type === "thunder" && !selfEmit && useBridge.getState().soundOn) playThunder(e.strength);
    else if (e.type === "chime") chime(e.kind);
  });
  const offTimer = timerEvents.onComplete((session) => chime(session.phase === "focus" ? "focus-end" : "break-end"));

  return () => {
    offGraph();
    offStore();
    offBridge();
    offTimer();
    clearInterval(sweep);
    clearTimeout(thunderTimer);
    for (const e of entries.values()) {
      e.recipe.dispose();
      e.recipe.output.disconnect();
      e.fader.disconnect();
    }
    entries.clear();
  };
}

/** Mount once in the app shell: runs the engine and unlocks audio on the first gesture. */
export function useAudioEngine() {
  useEffect(() => {
    const stop = startAudioEngine();
    const unlock = () => {
      unlockAudio();
      off();
    };
    const off = () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      off();
      stop();
    };
  }, []);
}
