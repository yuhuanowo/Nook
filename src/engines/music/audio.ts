import { getAudioGraph, unlockAudio } from "@/engines/audio/graph";
import type { MusicBus } from "./types";

/** Resolve the shared bus; unlocks audio (needs a user gesture) when it is still null. */
export async function getMusicBus(): Promise<MusicBus | null> {
  const g = getAudioGraph() ?? unlockAudio();
  return g ? { ctx: g.ctx, musicIn: g.musicIn } : null;
}
