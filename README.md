# Nook (窩)

[繁體中文](README_zhtw.md)

An immersive online study room: pixel-art scenes, a pomodoro timer, ambient sound and music, tasks and exam countdowns, freely arranged widgets, study-together rooms, two-way calendar sync and an AI study companion.

Live: https://study.yuhuanstudio.com

## Getting started

```sh
pnpm install                 # also builds the embedded YunUI (vendor/yunui)
cp .env.example .env.local   # optional: without a database, accounts and sync are off and everything else works
pnpm dev                     # http://localhost:3000
```

For Spotify sign-in open `http://127.0.0.1:3000` (Spotify rejects `localhost`).

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` / `pnpm build` | Development server / production build |
| `pnpm typecheck` · `pnpm lint` | Type check (including Next's generated route types) · ESLint |
| `pnpm test` | Unit tests (vitest) |
| `pnpm exec playwright test` | End-to-end tests (start `pnpm dev` first) |
| `pnpm yunui:audit` | Checks the UI follows YunUI (strict; CI runs it too) |
| `pnpm yunui:watch` | Rebuilds `vendor/yunui` on save while you edit it |
| `pnpm yunui:status` / `pull` / `push` | Sync between the embedded YunUI and the YunUI repo (below) |

## Layout

```
src/app/            Next.js routes and API (/api/*)
src/features/       Features: room (home screen, panels, settings), widgets, timer, tasks, music, account…
src/engines/        Scene (pixel animation), audio, music, and the shared scene/weather state (bridge)
src/lib/            Data (Dexie in the browser + Postgres/Drizzle on the server), auth (Better Auth), calendar sync, weather
vendor/yunui/       The embedded YunUI component library (source, editable)
drizzle/            Database migrations (applied automatically when the server starts)
tests/e2e/          Playwright tests
docs/               Developer guide, deployment, calendar, TODO, research notes
```

More: [Developer guide](docs/DEVELOPING.md) · [Deployment](docs/DEPLOY.md) · [Calendar sync](docs/CALENDAR.md) · [Status](docs/STATUS.md) · [TODO](docs/TODO.md)

## UI and YunUI

The interface is built only from YunUI components; no hand-rolled buttons or inputs (`pnpm yunui:audit` enforces it). If a component is missing or needs a change, edit `vendor/yunui/src` directly:

1. Keep `pnpm yunui:watch` running; on save Nook picks up the new build.
2. Run YunUI's own tests: `pnpm --filter @yuhuanowo/yunui test`.
3. When it's ready, `pnpm yunui:push` copies the changed files back to the YunUI repo (it must be checked out locally; point `YUNUI_DIR` at it). Check them against YunUI's design rules there, then commit.
4. When YunUI has new work: `pnpm yunui:pull`. A file changed on both sides stops the pull so you merge it by hand; nothing is overwritten.

Model and provider marks are served from `public/yunui-icons` (`YunUIProvider` in `src/app/Providers.tsx` sets `iconBasePath`), never from a CDN; after YunUI adds icons, run `pnpm yunui:icons` to copy them.

`vendor/yunui/.upstream.json` records which YunUI version this copy matches and the fingerprint of every file at the last sync.

## Deployment

Pushing to `main` runs the type check and tests in GitHub Actions, builds the Docker image, pushes it to GHCR and asks Dokploy to redeploy. Setup: [docs/DEPLOY.md](docs/DEPLOY.md).
