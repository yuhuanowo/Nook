"use client";

import { useRef, useState } from "react";
import { Button, Input, Slider, Switch, cn } from "@yuhuanowo/yunui";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSceneUrl } from "@/lib/scenes/blobs";
import { focusFromPointer, GRID, nearestCell } from "@/lib/scenes/geometry";
import { useScenes } from "@/lib/scenes/store";
import type { SceneMeta } from "@/lib/scenes/types";

/** What can be changed about one of the person's scenes. Every change shows on the backdrop at once. */
export function SceneEditor({ meta, onDelete }: { meta: SceneMeta; onDelete: () => void }) {
  const tt = useTranslations("room.panels.scenes.mine.editor");
  const edit = useScenes((s) => s.edit);
  const [name, setName] = useState(meta.name);
  const nameId = `scene-name-${meta.id}`;
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={nameId} className="text-xs font-medium text-muted-foreground">
          {tt("name")}
        </label>
        <Input
          id={nameId}
          value={name}
          maxLength={40}
          onChange={(e) => {
            setName(e.target.value);
            if (e.target.value.trim()) edit(meta.id, { name: e.target.value });
          }}
          onBlur={() => !name.trim() && setName(meta.name)}
        />
      </div>

      <FocusPicker meta={meta} />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium" id={`px-${meta.id}`}>
            {tt("pixel")}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{tt("pixelHint")}</p>
        </div>
        <Switch size="sm" checked={meta.pixelated} onCheckedChange={(v) => edit(meta.id, { pixelated: v })} aria-labelledby={`px-${meta.id}`} />
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium">{tt("dim")}</p>
          <span className="text-xs text-muted-foreground tabular-nums">{tt("dimValue", { n: Math.round(meta.dim * 100) })}</span>
        </div>
        <Slider label={tt("dim")} value={[Math.round(meta.dim * 100)]} min={0} max={100} step={5} onValueChange={([v]) => edit(meta.id, { dim: v / 100 })} />
        <p className="text-xs text-muted-foreground">{tt("dimHint")}</p>
      </div>

      <Button variant="ghost" size="sm" className="w-full justify-start gap-2 text-destructive hover:text-destructive" onClick={onDelete}>
        <Trash2 className="size-4" />
        {tt("delete")}
      </Button>
    </div>
  );
}

/** Drag the dot over the picture, or pick one of nine spots: the part that stays in view when the screen crops it. */
function FocusPicker({ meta }: { meta: SceneMeta }) {
  const tt = useTranslations("room.panels.scenes.mine.editor");
  const edit = useScenes((s) => s.edit);
  const thumb = useSceneUrl(meta.id, "thumb");
  const box = useRef<HTMLDivElement>(null);
  const cell = nearestCell(meta.focusX, meta.focusY);
  const labels = tt.raw("cells") as string[];
  const move = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const p = focusFromPointer(e.clientX, e.clientY, r);
    edit(meta.id, { focusX: p.x, focusY: p.y });
  };
  const key = (e: React.KeyboardEvent) => {
    const d: Record<string, [number, number]> = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] };
    const step = d[e.key];
    if (!step) return;
    e.preventDefault();
    edit(meta.id, { focusX: meta.focusX + step[0], focusY: meta.focusY + step[1] });
  };
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-medium" id={`focus-${meta.id}`}>
        {tt("focus")}
      </p>
      <div className="flex items-stretch gap-3">
        <div className="flex min-w-0 flex-1 items-center justify-center">
        <div
          ref={box}
          // the whole picture, so a point on it is the point that is kept
          style={{ aspectRatio: `${meta.width} / ${meta.height}`, width: `min(100%, ${Math.round((meta.width / meta.height) * 112)}px)` }}
          className="relative touch-none overflow-hidden rounded-lg bg-muted"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            move(e);
          }}
          onPointerMove={(e) => e.buttons === 1 && move(e)}
        >
          {thumb && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" draggable={false} className="size-full object-cover" style={{ imageRendering: meta.pixelated ? "pixelated" : undefined }} />
          )}
          <button
            type="button"
            role="slider"
            aria-label={tt("focus")}
            aria-valuetext={labels[cell.row * 3 + cell.col]}
            aria-valuenow={Math.round(meta.focusX * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            onKeyDown={key}
            className="absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-white/30 shadow-[0_0_0_1px_rgb(0_0_0/.5)] outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ left: `${meta.focusX * 100}%`, top: `${meta.focusY * 100}%` }}
          />
        </div>
        </div>
        <div role="radiogroup" aria-labelledby={`focus-${meta.id}`} className="grid shrink-0 grid-cols-3 gap-1 self-center">
          {labels.map((label, i) => {
            const col = i % 3;
            const row = Math.floor(i / 3);
            const on = cell.col === col && cell.row === row;
            return (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={label}
                title={label}
                tabIndex={on ? 0 : -1}
                onClick={() => edit(meta.id, { focusX: GRID[col], focusY: GRID[row] })}
                onKeyDown={(e) => {
                  const dx = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                  const dy = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
                  if (!dx && !dy) return;
                  e.preventDefault();
                  const c = Math.min(2, Math.max(0, col + dx));
                  const r = Math.min(2, Math.max(0, row + dy));
                  edit(meta.id, { focusX: GRID[c], focusY: GRID[r] });
                  requestAnimationFrame(() => (e.currentTarget.parentElement?.children[r * 3 + c] as HTMLElement | undefined)?.focus());
                }}
                className={cn("size-6 rounded-md border border-border bg-muted/60 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring", on && "border-foreground bg-foreground")}
              />
            );
          })}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {tt("focusHint")}
      </p>
    </div>
  );
}
