"use client";

import { useState, useSyncExternalStore } from "react";
import { Plus, Search } from "lucide-react";
import { Button, Card, IconButton, Input, cn } from "@yuhuanowo/yunui";
import { useRoomPrefs } from "@/features/room/store";
import { typeOf, useWidgets, type Page, type SizeKey } from "./store";
import { CATEGORIES, SIZES, WIDGETS, type WidgetDef } from "./widgets";
import { px } from "./grid";
import { fits, useGridInfo } from "./fit";
import { IconTile } from "@yuhuanowo/yunui/patterns";
import { useTranslations } from "next-intl";

/** previews at half size (a large 2×2 is 160px); a little smaller on phones so every size fits the pane */
const usePreviewScale = () =>
  useSyncExternalStore(
    (cb) => {
      const m = matchMedia("(max-width: 639px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => (matchMedia("(max-width: 639px)").matches ? 0.36 : 0.5),
    () => 0.5,
  );

/**
 * Edit mode's widget gallery, after macOS's "Edit Widgets": a searchable list on
 * the left (grouped like apps), and on the right the chosen widget in every
 * size it comes in — live previews side by side, top-aligned, each with its +
 * on the top-left corner and its size underneath. + adds it (or, if it's on
 * screen already, switches it to that size); ✓ marks the size that's showing.
 */
export function WidgetGallery() {
  const t = useTranslations("widgets");
  // the gallery adds to the page you're on (each mode is its own page)
  const page = useRoomPrefs((s) => s.mode) as Page;
  const board = useWidgets((s) => s.boards[page]);
  const countOf = (id: string) => board.ids.filter((k) => typeOf(k) === id).length;
  const PREVIEW = usePreviewScale();
  const [q, setQ] = useState("");
  const [picked, setSel] = useState(WIDGETS[0].id);
  const query = q.trim();
  const match = (w: WidgetDef) => !query || w.name.includes(query) || w.desc.includes(query);
  // searching shows its first match beside the list, unless the one picked matches too
  const def = WIDGETS.find((w) => w.id === picked && match(w)) ?? WIDGETS.find(match) ?? WIDGETS.find((w) => w.id === picked)!;
  const sel = def.id;

  // re-check room whenever the grid or what's reserved changes
  useGridInfo((s) => s.reserved);
  // like iOS: every + adds another one (two clocks, three notes…)
  const add = (k: SizeKey) => useWidgets.getState().add(page, def.id, k);

  return (
    <Card className="nook-gallery pointer-events-auto fixed bottom-[var(--bar-bottom)] left-1/2 flex h-[320px] w-[min(100vw-2rem,880px)] -translate-x-1/2 overflow-hidden rounded-[28px] border-border bg-background/95 p-0 shadow-2xl backdrop-blur-xl max-sm:h-[340px] max-sm:flex-col">
      {/* the list, like the apps column */}
      <nav aria-label={t("gallery.list")} className="flex w-56 shrink-0 flex-col border-r border-border max-sm:w-full max-sm:border-r-0 max-sm:border-b">
        <div className="relative p-3 pb-2">
          <Search className="pointer-events-none absolute top-1/2 left-5 z-10 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("gallery.search")} aria-label={t("gallery.search")} className="h-8 pl-8 text-sm" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto [mask-image:linear-gradient(to_bottom,black_calc(100%-28px),transparent)] px-2 pb-8 max-sm:[mask-image:none] max-sm:flex max-sm:gap-1 max-sm:overflow-x-auto max-sm:overflow-y-hidden max-sm:pb-2">
          {CATEGORIES.map((c) => {
            const items = WIDGETS.filter((w) => w.category === c.value && match(w));
            if (!items.length) return null;
            return (
              <div key={c.value} className="max-sm:contents">
                <p className="px-2 pt-2 pb-1 text-[11px] font-medium text-muted-foreground max-sm:hidden">{t(`categories.${c.value}`)}</p>
                {items.map((w) => (
                  <Button
                    key={w.id}
                    variant={w.id === sel ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => setSel(w.id)}
                    aria-current={w.id === sel ? "true" : undefined}
                    className="h-8 w-full justify-start gap-2.5 px-2 font-normal max-sm:w-auto max-sm:shrink-0"
                  >
                    <IconTile size={20} className="bg-[var(--nook-accent)]/85 text-white">
                      <w.icon />
                    </IconTile>
                    <span className="truncate">{t(`defs.${w.id}.name`)}</span>
                    {countOf(w.id) > 0 && (
                      <span className="ml-auto text-xs text-muted-foreground tabular-nums max-sm:hidden" aria-hidden data-count={countOf(w.id)}>
                        {countOf(w.id)}
                      </span>
                    )}
                  </Button>
                ))}
              </div>
            );
          })}
        </div>
      </nav>

      {/* the chosen widget, every size */}
      <section className="flex min-w-0 flex-1 flex-col p-5 max-sm:p-4" aria-label={t(`defs.${def.id}.name`)}>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{t(`defs.${def.id}.name`)}</h2>
          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{t(`defs.${def.id}.desc`)}</p>
        </div>
        <ul className="mt-4 flex min-h-0 flex-1 items-start gap-6 overflow-x-auto pt-2 pl-2 max-sm:mt-3 max-sm:gap-4">
          {def.sizes.map((k) => {
            const s = SIZES[k];
            // beside the clock / timer there may be no room for the bigger sizes
            const room = fits(page, def.id, k);
            return (
              <li key={k} className="flex shrink-0 flex-col items-center gap-2">
                <span className="relative">
                  {/* the real widget, scaled down (inert: it's a picture; the badge is the control) */}
                  <span
                    inert
                    aria-hidden
                    className={cn("pointer-events-none relative block overflow-hidden rounded-[14px] border bg-background/80 shadow-sm", "border-border", !room && "opacity-40")}
                    style={{
                      width: px(s.w) * PREVIEW,
                      height: px(s.h) * PREVIEW,
                    }}
                  >
                    <span
                      className="absolute top-0 left-0 block origin-top-left p-4"
                      style={{
                        width: px(s.w),
                        height: px(s.h),
                        scale: String(PREVIEW),
                      }}
                    >
                      <def.Body size={k} opts={{}} look="auto" />
                    </span>
                  </span>
                  {/* top-left, on the corner's curve, like macOS */}
                  {room && (
                    <IconButton
                      label={t("gallery.add", { name: t(`defs.${def.id}.name`), size: t(`sizes.${k}`) })}
                      icon={<Plus />}
                      onClick={() => add(k)}
                      className="absolute -top-2 -left-2 grid size-[22px] place-items-center rounded-full [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2.5 [@media(pointer:coarse)]:after:content-[''] bg-white p-0 text-black shadow-[0_1px_4px_rgb(0_0_0/0.5)] hover:bg-white/90 hover:text-black [&_svg]:size-3 [&_svg]:stroke-[3]"
                    />
                  )}
                </span>
                <span className="text-xs text-muted-foreground">{room ? t(`sizes.${k}`) : t("gallery.noRoom", { size: t(`sizes.${k}`) })}</span>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 shrink-0 text-xs text-muted-foreground max-sm:hidden">{t("gallery.hint")}</p>
      </section>
    </Card>
  );
}
