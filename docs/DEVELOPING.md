# Developer guide

[繁體中文](DEVELOPING_zhtw.md)

For anyone changing Nook: the stack, how data flows, and the traps we have already fallen into. The big picture is in [ARCHITECTURE.md](ARCHITECTURE.md).

## Stack

Next.js 16 (App Router, Turbopack, `cacheComponents: true`) · React 19 · TypeScript · Tailwind 4 · **YunUI** (`@yuhuanowo/yunui`) · zustand · Dexie (browser database) · Drizzle + Postgres · Better Auth · zod · Tone.js (generated music) · dnd-kit (widget dragging) · tsdav (CalDAV) · Claude Agent SDK (study companion) · vitest · Playwright.

**Next 16 is not the Next.js you know.** Before writing Next-specific code, read the matching guide in `node_modules/next/dist/docs/` (caching, `use cache`, route handlers, `proxy.ts` replacing middleware).

## Rules

- **UI uses YunUI only.** No raw `<button>` or `<input>`; add what's missing to YunUI (see "UI and YunUI" below). `pnpm yunui:audit` checks this.
- **UI copy lives in `messages/zh-TW.json` and `messages/en.json`** (next-intl), Traditional Chinese first: plain words that say what pressing a control does. Chinese left in code needs a `// i18n: keep` comment saying why.
- Pure logic gets a vitest test next to it (`*.test.ts`); on-screen behaviour gets Playwright (`tests/e2e`). A spec takes
  `test` and `expect` from `tests/e2e/fixtures.ts`, not from `@playwright/test`: it closes the browser contexts a test
  opens itself, which otherwise keep a live room running and slow every later test (a unit test checks the imports).
- Only modules that use hooks or browser APIs start with `"use client"`; engines must be importable on the server (no `window` at module top level).
- Formatting: prettier (`.prettierrc.json`, width 200); `pnpm format` or `pnpm exec prettier --write <files>`.
- Docs in the repo are English; a Chinese version is a separate `<name>_zhtw.md`.
- Menus and lists opened from a panel are drawn at the end of `<body>`. A panel that closes on an outside press asks
  `inFloatingLayer` (`src/lib/floating-layer.ts`) first. A test tagged `@webkit` also runs in Safari's engine
  (`--project=webkit`; once: `pnpm exec playwright install webkit`): tag what depends on focus, scrolling or menus.
- Before handing work in: `pnpm check` (lint, types, formatting, YunUI audit, unit tests; the pre-push hook runs it too), plus Playwright if you touched the screen.
- A new dependency must be under a licence `scripts/licenses.mjs` already allows; `pnpm licenses:check` (in CI) fails otherwise.

## UI and YunUI

The interface is built only from YunUI components (`@yuhuanowo/yunui` on npm, an exact version in `package.json`); no hand-rolled buttons or inputs (`pnpm yunui:audit` enforces it). A missing component, or one that needs a change, is added in the [YunUI repo](https://github.com/YuhuanStudio/YunUI):

1. Change it there and run its tests (`pnpm test`).
2. To try it in Nook before it is released: `pnpm build && pnpm pack` in YunUI, then `pnpm add <the .tgz>` here. Don't commit that.
3. Once the new version is on npm, raise it here (`pnpm add -E @yuhuanowo/yunui@<version>`) and commit `package.json` with the lockfile.

Model and provider marks are served from `public/yunui-icons` (`YunUIProvider` in `src/app/Providers.tsx` sets `iconBasePath`), never from a CDN; after raising the version, run `pnpm yunui:icons` to copy them (a unit test checks they match).

## Traps (read these)

- **A GET route that reads environment variables must `await connection()`** (from `next/server`). With `cacheComponents`, a GET that doesn't touch the request is answered **at build time**, so the server's settings are never read (that is how "sign-in not open" and "companion not enabled" happened). `src/app/api/routes.test.ts` guards it.
- **`process.env.NEXT_PUBLIC_*` is fixed at build time**, even on the server and even with a computed name. To read a value set at run time (Dokploy env), look it up in `Object.entries(process.env)` like `/api/site-config` does.
- **Don't hide `.nook-ui` with `pointer-events: none` alone**: children often set `pointer-events-auto`; use `visibility: hidden`. Things that must stay while idle (the now-playing card) need `visibility: visible`.
- **A `filter`, a `mask`, or an animation with `fill: both` on an ancestor breaks the frosted glass (backdrop-filter) inside it.** Put masks on the card itself.
- Schema changes: edit `src/lib/db/schema.ts`, run `pnpm exec drizzle-kit generate`; the server applies migrations when it starts (`src/instrumentation.ts`).

## How data flows

- **Local first**: tasks, exams and focus sessions live in Dexie (`src/lib/db/local.ts`); once signed in, `/api/sync` syncs them both ways with the server. Everything works without a database.
- **Shared scene and sound state**: `useBridge` (`src/engines/bridge/store.ts`) — scene, weather, location, each ambient sound's volume, the window. Engines subscribe; the UI writes intent.
- **Pomodoro**: `useTimer` (`src/features/timer/store.ts`), driven by `endsAt`; completion fires `timerEvents.onComplete`, which stats subscribe to.
- **Now playing**: `src/features/music/nowPlaying.ts` unifies Nook's own music, YouTube and Spotify (here or on another device); widgets, the player card and the system's Now Playing all read it.
- **Widgets**: `src/features/widgets/`. `widgets.tsx` is the list; the bodies are in `w-time.tsx`, `w-study.tsx`, `w-room.tsx`; shared design pieces (ring, bars, empty state…) in `kit.tsx`; placing and dragging in `WidgetLayer.tsx` and `grid.ts`. To add one: add an id to `WidgetId` in `store.ts`, write its Body, add it to `WIDGETS`.

## Visual language

The scene is the page; the interface floats on it as frosted glass (YunUI Toolbar, Card). The accent follows 外觀 → 主色 (`--nook-accent`). Motion is soft, 200–500 ms, and honours `prefers-reduced-motion`. Widgets follow iOS: a small caption, one big thing, a little context; empty states have a glyph and one line telling you what to do.
