"use client";

import { useSyncExternalStore } from "react";
import { Toaster } from "@/components/ui/sonner";
import { ExamCountdown } from "@/features/exams";
import { useSharedMix } from "@/features/mixer/useSharedMix";
import { useSessionRecorder } from "@/features/stats/recorder";
import { TimerEffects } from "@/features/timer/ui/TimerEffects";
// INTEGRATION (audio agent): engines/audio/engine must exist and export useAudioEngine.
import { useAudioEngine } from "@/engines/audio/engine";
import { useSession } from "@/lib/auth/client";
import { useSync } from "@/lib/db/sync-client";
import { useWeatherSync } from "@/lib/weather/useWeatherSync";
import { Clock } from "./Clock";
import { CommandPalette } from "./commands/CommandPalette";
import { ShortcutsSheet } from "./commands/ShortcutsSheet";
import { registerBuiltinCommands } from "./commands/builtins";
import { useHotkeys } from "./commands/useHotkeys";
import { MediaBar } from "./MediaBar";
import { useIdle } from "./useIdle";
import { registerBuiltinWidgets } from "./widgets/builtins";
import { WidgetLayer } from "./widgets/WidgetLayer";

registerBuiltinWidgets();
registerBuiltinCommands();

const subscribe = () => () => {};

/** Everything that floats over the scene. Rendered after mount to avoid hydration drift (persisted prefs, clock). */
export function Shell() {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return mounted ? <ShellInner /> : null;
}

function ShellInner() {
  const { data: session } = useSession();
  useAudioEngine();
  useSessionRecorder();
  useWeatherSync();
  useSync(session?.user?.id);
  useSharedMix();
  useHotkeys();
  useIdle();

  return (
    <>
      <TimerEffects />
      <Clock>
        <ExamCountdown />
      </Clock>
      <WidgetLayer />
      <MediaBar />
      <CommandPalette />
      <ShortcutsSheet />
      <Toaster position="top-center" theme="dark" />
    </>
  );
}
