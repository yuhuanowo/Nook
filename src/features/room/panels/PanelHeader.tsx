import type { ReactNode } from "react";

/** Title row shared by the floating panels: quiet title, muted meta or an action on the right. */
export function PanelHeader({ title, meta, action }: { title: ReactNode; meta?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {action ?? (meta != null && <span className="text-xs text-muted-foreground">{meta}</span>)}
    </div>
  );
}
