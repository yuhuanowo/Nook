"use client";

import { Suspense, lazy, useState, useSyncExternalStore, type ComponentType } from "react";
import { useRoomUi } from "./store";

/*
 * Settings, sign-in, the command palette and the shortcut list are closed on every first load, so their code (the
 * settings panes, the sign-in form and its auth client, the palette's whole command list) is not in it. Each loads the
 * first time its flag in useRoomUi turns on (hotkeys and buttons only flip that flag), and stays mounted after, so its
 * closing animation and state work as before. The preloaders run on hover/focus of the buttons, and on idle (Dock.tsx).
 */
const loadSettingsModule = () => import("./SettingsSheet");

/** mounts the dialog the first time its flag turns on, or as soon as its code has arrived (a preload), so opening it is as before */
function onOpen(load: () => Promise<{ default: ComponentType }>, flag: (s: ReturnType<typeof useRoomUi.getState>) => boolean) {
  let arrived = false;
  const subs = new Set<() => void>();
  const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
  const preload = () =>
    load().then((m) => {
      if (!arrived) {
        arrived = true;
        subs.forEach((f) => f());
      }
      return m;
    });
  const Lazy = lazy(preload);
  function Mount() {
    const open = useRoomUi(flag);
    const ready = useSyncExternalStore(
      subscribe,
      () => arrived,
      () => false,
    );
    const [seen, setSeen] = useState(false);
    if (open && !seen) setSeen(true);
    return seen || ready ? (
      <Suspense fallback={null}>
        <Lazy />
      </Suspense>
    ) : null;
  }
  return {
    Mount,
    preload: () =>
      preload().then(
        () => {},
        () => {},
      ),
  };
}

const settings = onOpen(
  () => loadSettingsModule().then((m) => ({ default: m.SettingsSheet })),
  (s) => s.settings,
);
const login = onOpen(
  () => import("@/features/account/LoginDialog").then((m) => ({ default: m.LoginDialog })),
  (s) => s.login,
);
const palette = onOpen(
  () => import("./Palette").then((m) => ({ default: m.Palette })),
  (s) => s.palette,
);
const shortcuts = onOpen(
  () => import("./Shortcuts").then((m) => ({ default: m.ShortcutsDialog })),
  (s) => s.shortcuts,
);

export const SettingsMount = settings.Mount;
export const LoginMount = login.Mount;
export const PaletteMount = palette.Mount;
export const ShortcutsMount = shortcuts.Mount;
export const preloadSettings = settings.preload;
/** settles once every dialog's code, and every settings pane's, is here */
export const preloadDialogs = () =>
  Promise.all([
    settings.preload(),
    login.preload(),
    palette.preload(),
    shortcuts.preload(),
    loadSettingsModule().then(
      (m) => m.preloadPanes(),
      () => {},
    ),
  ]);
