# Developer guide

[繁體中文](DEVELOPING_zhtw.md)

For anyone changing Nook: the stack, how data flows, and the traps we have already fallen into. The product plan is `../../PLAN.md`.

## Stack

Next.js 16 (App Router, Turbopack, `cacheComponents: true`) · React 19 · TypeScript · Tailwind 4 · **YunUI** (`vendor/yunui`, embedded source) · zustand · Dexie (browser database) · Drizzle + Postgres · Better Auth · zod · Tone.js (generated music) · dnd-kit (widget dragging) · tsdav (CalDAV) · Claude Agent SDK (study companion) · vitest · Playwright.

**Next 16 is not the Next.js you know.** Before writing Next-specific code, read the matching guide in `node_modules/next/dist/docs/` (caching, `use cache`, route handlers, `proxy.ts` replacing middleware).

## Rules

- **UI uses YunUI only.** No raw `<button>` or `<input>`; add what's missing to `vendor/yunui` (see "UI and YunUI" in the README). `pnpm yunui:audit` checks this.
- **UI copy is Traditional Chinese**, written in the component: plain words that say what pressing a control does.
- Pure logic gets a vitest test next to it (`*.test.ts`); on-screen behaviour gets Playwright (`tests/e2e`).
- Only modules that use hooks or browser APIs start with `"use client"`; engines must be importable on the server (no `window` at module top level).
- Formatting: prettier at width 200 (`npx prettier --print-width 200 --write <files>`).
- Docs in the repo are English; a Chinese version is a separate `<name>_zhtw.md`.
- Before handing work in: `pnpm typecheck && pnpm lint && pnpm yunui:audit && pnpm test`, plus Playwright if you touched the screen.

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
