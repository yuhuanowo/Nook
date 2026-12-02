import type { ComponentType, ReactNode } from "react";

export interface WidgetPos {
  /** px offsets from the viewport edges; give one of left/right and one of top/bottom */
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
}

export interface WidgetDef {
  id: string;
  title: string;
  icon: ComponentType<{ className?: string }>;
  defaultOpen?: boolean;
  defaultPos: WidgetPos;
  /** card width in px (free layout) */
  width?: number;
  /** keyboard shortcut digit, "1".."9" (also registered as a command) */
  hotkey?: string;
  render: () => ReactNode;
}

const widgets = new Map<string, WidgetDef>();

export function registerWidget(def: WidgetDef) {
  widgets.set(def.id, def);
}

export function getWidget(id: string) {
  return widgets.get(id);
}

/** Registration order = dock order. */
export function listWidgets(): WidgetDef[] {
  return [...widgets.values()];
}
