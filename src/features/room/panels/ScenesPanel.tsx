"use client";

import { useEffect } from "react";

import { Button, ChoiceCard, Switch } from "@yuhuanowo/yunui";
import { Shuffle } from "lucide-react";
import { useRoomUi } from "../store";
import { useWeatherPlace, weatherLine } from "@/features/scene/WeatherSettings";
import { useBridge } from "@/engines/bridge/store";
import { MINIMAL_ID, SPRITE_SCENES, isMinimal } from "@/engines/scene/sprite/scenes";
import { FLOW_GRADIENTS, GRADIENT_PREFIX, SOFT_GRADIENTS, type Backdrop } from "@/engines/scene/gradient/presets";
import { GradientThumb } from "@/features/scene/GradientStage";
import { shuffleScene } from "@/features/scene/scenePrefs";
import { MinimalThumb } from "@/features/scene/MinimalThumb";
import { LOCAL_PREFIX, localName, localSrc, useLocalScenes } from "@/engines/scene/local";
import { PanelHeader } from "./PanelHeader";

/** Pick a place to sit. The sky over it is set in Settings → 場景與天氣. */
export function ScenesPanel() {
  const sceneId = useBridge((s) => s.sceneId);
  // re-render when the sky changes so the status line stays true
  useBridge((s) => s.syncMode);
  useBridge((s) => s.weather);
  const place = useWeatherPlace();
  const b = useBridge.getState();

  return (
    <div>
      <PanelHeader
        title="場景"
        action={
          <Button size="sm" variant="ghost" className="h-7 gap-1.5 px-2 text-xs" onClick={shuffleScene} title="隨機換一個場景（⌘K：隨機場景）">
            <Shuffle className="size-3.5" />
            隨機
          </Button>
        }
      />
      <div className="-mr-2 max-h-[min(56vh,520px)] overflow-y-auto pr-2">
        <LocalScenes sceneId={sceneId} />
        <GeneratedScenes sceneId={sceneId} />
        <p className="mt-4 mb-2 text-xs text-muted-foreground">像素場景</p>
        <div className="grid grid-cols-2 gap-2">
          {SPRITE_SCENES.map((sc) => {
            const on = sc.id === sceneId;
            return (
              <ChoiceCard
                key={sc.id}
                selected={on}
                onClick={() => b.setScene(sc.id)}
                // eslint-disable-next-line @next/next/no-img-element
                media={<img src={sc.thumb} alt="" loading="lazy" className="aspect-video object-cover [image-rendering:pixelated]" />}
                title={sc.name}
                description={sc.credit.author}
              />
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex min-h-8 items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
        <span>{weatherLine(useBridge.getState(), place)}</span>
        <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => useRoomUi.getState().setSettings(true, "scene")}>
          天氣設定
        </Button>
      </div>
    </div>
  );
}

/** Backdrops made live on the GPU, in two families: 柔光 (soft drifting masses) and 流動 (colours folding like ink). */
function GeneratedScenes({ sceneId }: { sceneId: string }) {
  const moving = useBridge((s) => s.sceneMotion);
  const card = (g: Backdrop) => (
    <ChoiceCard
      key={g.id}
      selected={sceneId === GRADIENT_PREFIX + g.id}
      onClick={() => useBridge.getState().setScene(GRADIENT_PREFIX + g.id)}
      media={<GradientThumb preset={g} />}
      title={g.name}
      description={g.note}
    />
  );
  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">柔光</p>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          會動
          <Switch size="sm" checked={moving} onCheckedChange={(v) => useBridge.getState().setScenePrefs({ sceneMotion: v })} aria-label="生成的背景會動" />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <ChoiceCard selected={isMinimal(sceneId)} onClick={() => useBridge.getState().setScene(MINIMAL_ID)} media={<MinimalThumb />} title="極簡" description="只有時鐘" />
        {SOFT_GRADIENTS.map(card)}
      </div>
      <p className="mt-4 mb-2 text-xs text-muted-foreground">流動</p>
      <div className="grid grid-cols-2 gap-2">{FLOW_GRADIENTS.map(card)}</div>
    </>
  );
}

/** Pictures that live only on this computer (public/local-scenes). Never shown on the public site. */
export function LocalScenes({ sceneId }: { sceneId: string }) {
  const { files, load } = useLocalScenes();
  useEffect(load, [load]);
  if (files.length === 0) return null;
  return (
    <>
      <p className="mb-2 text-xs text-muted-foreground">你的圖（只在這台電腦，不會上線）</p>
      <div className="mb-4 grid grid-cols-2 gap-2">
        {files.map((f) => (
          <ChoiceCard
            key={f}
            selected={sceneId === LOCAL_PREFIX + f}
            onClick={() => useBridge.getState().setScene(LOCAL_PREFIX + f)}
            // eslint-disable-next-line @next/next/no-img-element
            media={<img src={localSrc(f)} alt="" loading="lazy" className="aspect-video object-cover [image-rendering:pixelated]" />}
            title={localName(f, files)}
          />
        ))}
      </div>
    </>
  );
}
