/*
 * Menus, lists, dialogs and toasts opened from inside a panel are drawn at the end of <body>, not inside the panel.
 * A panel that closes on an outside press must not take a press on one of them for a press outside. Every such
 * handler asks here, so a new kind of floating layer is added in one place.
 */
const FLOATING = "[data-yunui-floating],[data-radix-popper-content-wrapper],[role=dialog],[role=menu],[data-sonner-toaster]";

export function inFloatingLayer(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(FLOATING);
}
