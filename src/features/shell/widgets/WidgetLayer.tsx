"use client";

import { useEffect, useRef, type RefObject } from "react";
import {
  AnimatePresence,
  motion,
  useDragControls,
  useMotionValue,
} from "motion/react";
import { ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePrefs } from "../store";
import { useIsPhone } from "../useMediaQuery";
import { listWidgets, type WidgetDef } from "./registry";
import { useWidgets } from "./store";

const MARGIN = 12;
const SNAP = 24;

/** Free layout or dock layout, chosen from prefs; phones are always dock. */
export function WidgetLayer() {
  const layout = usePrefs((s) => s.layout);
  const phone = useIsPhone();
  return layout === "free" && !phone ? <FreeLayer /> : <DockLayer phone={phone} />;
}

/* ------------------------------ free layout ------------------------------ */

function FreeLayer() {
  const layerRef = useRef<HTMLDivElement>(null);
  const defs = listWidgets();
  return (
    <div
      ref={layerRef}
      className="idle-fade pointer-events-none fixed inset-0 z-20"
      aria-label="工具視窗"
    >
      <AnimatePresence>
        {defs.map((d) => (
          <FreeCard key={d.id} def={d} layerRef={layerRef} />
        ))}
      </AnimatePresence>
    </div>
  );
}

function FreeCard({ def, layerRef }: { def: WidgetDef; layerRef: RefObject<HTMLDivElement | null> }) {
  const open = useWidgets((s) => s.open[def.id] ?? def.defaultOpen ?? false);
  const collapsed = useWidgets((s) => s.collapsed[def.id] ?? false);
  const pos = useWidgets((s) => s.pos[def.id]);
  const z = useWidgets((s) => s.z[def.id] ?? 10);
  const { setOpen, toggleCollapsed, setPos, focus } = useWidgets.getState();

  const ref = useRef<HTMLDivElement>(null);
  const controls = useDragControls();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);

  // keep persisted positions inside the viewport when it shrinks
  useEffect(() => {
    if (!pos || !open) return;
    const clamp = () => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = Math.max(MARGIN, Math.min(r.left, window.innerWidth - r.width - MARGIN));
      const y = Math.max(MARGIN, Math.min(r.top, window.innerHeight - r.height - MARGIN));
      if (Math.abs(x - r.left) > 1 || Math.abs(y - r.top) > 1) setPos(def.id, { x, y });
    };
    clamp();
    window.addEventListener("resize", clamp);
    return () => window.removeEventListener("resize", clamp);
  }, [pos, open, def.id, setPos]);

  if (!open) return null;

  const Icon = def.icon;
  const place = pos ? { left: pos.x, top: pos.y } : def.defaultPos;

  const onDragEnd = () => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let x = r.left;
    let y = r.top;
    if (x < SNAP + MARGIN) x = MARGIN;
    if (window.innerWidth - r.right < SNAP + MARGIN) x = window.innerWidth - r.width - MARGIN;
    if (y < SNAP + MARGIN) y = MARGIN;
    if (window.innerHeight - r.bottom < SNAP + MARGIN) y = window.innerHeight - r.height - MARGIN;
    setPos(def.id, { x, y });
    mx.set(0);
    my.set(0);
  };

  return (
    <motion.section
      ref={ref}
      role="region"
      aria-label={def.title}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      drag
      dragControls={controls}
      dragListener={false}
      dragConstraints={layerRef}
      dragElastic={0}
      dragMomentum={false}
      onDragEnd={onDragEnd}
      onPointerDown={() => focus(def.id)}
      style={{ x: mx, y: my, zIndex: z, width: def.width ?? 320, ...place }}
      className="glass pointer-events-auto absolute max-w-[calc(100vw-1.5rem)] rounded-2xl"
    >
      <header
        className="flex h-11 cursor-grab touch-none items-center gap-2 pr-1 pl-4 select-none active:cursor-grabbing"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          controls.start(e);
        }}
        onDoubleClick={() => toggleCollapsed(def.id)}
      >
        <Icon className="size-4 text-white/70" />
        <h2 className="flex-1 truncate text-sm font-medium text-white/90">{def.title}</h2>
        <IconBtn label={collapsed ? `展開${def.title}` : `收合${def.title}`} onClick={() => toggleCollapsed(def.id)}>
          <ChevronDown className={cn("size-4 transition-transform", collapsed && "-rotate-90")} />
        </IconBtn>
        <IconBtn label={`關閉${def.title}`} onClick={() => setOpen(def.id, false)}>
          <X className="size-4" />
        </IconBtn>
      </header>
      {!collapsed && (
        <div className="no-scrollbar max-h-[calc(100dvh-13rem)] overflow-y-auto px-4 pt-1 pb-4">
          {def.render()}
        </div>
      )}
    </motion.section>
  );
}

export function IconBtn({
  label,
  onClick,
  children,
  className,
  pressed,
}: {
  label: string;
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none",
        className,
      )}
    >
      {children}
    </button>
  );
}

/* ------------------------------ dock layout ------------------------------ */

function DockLayer({ phone }: { phone: boolean }) {
  const active = useWidgets((s) => s.dockActive);
  const setActive = useWidgets((s) => s.setDockActive);
  const defs = listWidgets();
  const current = defs.find((d) => d.id === active);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActive(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, setActive]);

  return (
    <div className="idle-fade pointer-events-none fixed inset-0 z-20">
      <nav
        aria-label="工具列"
        className={cn(
          "glass pointer-events-auto absolute flex flex-col gap-1 rounded-2xl p-1.5",
          phone ? "top-1/2 right-2 -translate-y-1/2" : "top-1/2 right-4 -translate-y-1/2",
        )}
      >
        {defs.map((d) => {
          const Icon = d.icon;
          const on = active === d.id;
          return (
            <button
              key={d.id}
              type="button"
              aria-label={d.title}
              title={d.title}
              aria-pressed={on}
              onClick={() => setActive(on ? null : d.id)}
              className={cn(
                "inline-flex size-11 items-center justify-center rounded-xl text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none",
                on && "bg-white/15 text-[#ffc27a]",
              )}
            >
              <Icon className="size-5" />
            </button>
          );
        })}
      </nav>

      <AnimatePresence>
        {current && (
          <>
            <motion.button
              key="backdrop"
              type="button"
              aria-label="關閉面板"
              tabIndex={-1}
              className="pointer-events-auto absolute inset-0 cursor-default"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setActive(null)}
            />
            <motion.section
              key={current.id}
              role="dialog"
              aria-label={current.title}
              initial={phone ? { y: 40, opacity: 0 } : { x: 40, opacity: 0 }}
              animate={{ x: 0, y: 0, opacity: 1 }}
              exit={phone ? { y: 40, opacity: 0 } : { x: 40, opacity: 0 }}
              transition={{ duration: 0.28, ease: "easeOut" }}
              className={cn(
                "glass pointer-events-auto absolute flex flex-col rounded-2xl bg-black/55!",
                phone
                  ? "inset-x-2 bottom-[4.75rem] max-h-[72dvh] rounded-3xl"
                  : "top-4 right-[5.25rem] bottom-24 w-[23rem] max-w-[calc(100vw-7rem)]",
              )}
            >
              <header className="flex h-12 shrink-0 items-center gap-2 pr-1 pl-4">
                {phone && <span className="absolute top-1.5 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-white/25" />}
                <current.icon className="size-4 text-white/70" />
                <h2 className="flex-1 text-sm font-medium">{current.title}</h2>
                <IconBtn label={`關閉${current.title}`} onClick={() => setActive(null)}>
                  <X className="size-4" />
                </IconBtn>
              </header>
              <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-4">{current.render()}</div>
            </motion.section>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
