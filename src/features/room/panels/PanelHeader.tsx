import type { ReactNode } from "react";
import { SegmentedSelect } from "@yuhuanowo/yunui";

interface Tabs<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}

/**
 * The one header every floating panel uses: title, and on the right either a
 * quiet note or the panel's actions; tabs (when the panel has them) run full
 * width underneath. Same height, spacing and type everywhere.
 */
export function PanelHeader<T extends string>({ title, meta, action, tabs }: { title: ReactNode; meta?: ReactNode; action?: ReactNode; tabs?: Tabs<T> }) {
  return (
    <div className="mb-4">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {action ?? (meta != null && <span className="truncate text-xs text-muted-foreground">{meta}</span>)}
      </div>
      {tabs && <SegmentedSelect className="mt-3 w-full" options={tabs.options} value={tabs.value} onChange={(v) => tabs.onChange(v as T)} />}
    </div>
  );
}
