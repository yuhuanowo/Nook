# Nook — engineering contracts

Read this before touching code. Product plan: `../../PLAN.md`. Reference repos (read-only, licences noted in PLAN.md §5): `../../reference/`.

## Stack (installed — do not change versions)
Next.js 16.4.6 (App Router, `cacheComponents: true`, Turbopack) · React 19.3.1 · TypeScript · Tailwind 4.3.5 · shadcn on **Base UI** (`src/components/ui/*`, add more with `pnpm dlx shadcn@latest add <name> -y`) · zustand 5 · Dexie 4 · motion 14 · zod 4 · suncalc · tone 15 · drizzle-orm + postgres · better-auth 1.7 · @anthropic-ai/claude-agent-sdk · lucide-react · vitest · @playwright/test.

**Next 16 differs from your training data.** Before writing Next-specific code read the relevant guide in `node_modules/next/dist/docs/` (e.g. caching: `01-app/**/cache*`, `use cache`, route handlers, `proxy.ts` replaces middleware).

## Directory ownership (parallel work — only edit what you own)
| Path | Owner |
|---|---|
| `src/engines/bridge/**`, `src/features/timer/store.ts`, `src/lib/db/types.ts`, `docs/CONTRACTS.md` | lead (read-only for others) |
| `src/engines/scene/**`, `src/features/scene/**` | lead |
| `src/engines/audio/**` | audio agent |
| `src/engines/music/**`, `public/music/**` | music agent |
| `src/lib/db/local.ts`, `src/features/{tasks,stats,exams}/**` | data agent |
| `src/lib/db/schema.ts`, `src/lib/db/server.ts`, `src/lib/auth/**`, `drizzle.config.ts`, `src/app/api/{auth,sync}/**` | server agent |
| `src/lib/weather/**`, `src/app/api/weather/**` | weather agent |
| `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `src/features/shell/**`, `src/features/timer/ui/**`, `src/features/mixer/**` | shell agent |
| `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `.github/**`, `.env.example`, `next.config.ts` | infra agent |

Need something in a file you don't own? Don't edit it — put the request in your final report.

## Rules
- Don't run `pnpm add`, `next dev` or `next build` (others share the tree). If a package is truly required, stop and report it.
- Type-check with `pnpm exec tsc --noEmit -p . 2>&1 | grep <your paths>`; fix only errors in your files. Lint: `pnpm exec eslint <your paths>`.
- Pure logic gets vitest tests next to it (`*.test.ts`), run with `pnpm exec vitest run <path>`.
- Client modules start with `"use client"` only when they use hooks/browser APIs. Engines must be SSR-safe to import (no `window` at module top level).
- UI copy is Traditional Chinese (zh-TW) first; keep strings in the component for now.
- Never commit; the lead commits.

## Shared state
- `useBridge` (`src/engines/bridge/store.ts`): scene, sync mode, location, weather, **mix** (per-sound 0..1), masterVolume, soundOn, windowOpen, lampOn. Engines subscribe; UI writes intent.
- `bridgeEvents`: one-shot `thunder` / `hotspot` / `chime` events that must hit picture and sound together.
- `deriveSceneParams()` (`derive.ts`): per-frame scene input; `effectiveWeather()` makes the rain slider add on-screen rain.
- `useTimer` + `timerEvents.onComplete` + `useTimerTicker()` + `useRemainingMs()` (`src/features/timer/store.ts`): endsAt-based pomodoro. Stats subscribe to `onComplete`.
- Entity types + sync payloads: `src/lib/db/types.ts`.

## Audio graph contract (audio agent implements, music agent consumes)
`src/engines/audio/graph.ts` exports `getAudioGraph(): { ctx: AudioContext; ambientIn: GainNode; musicIn: GainNode; master: GainNode; analyser: AnalyserNode } | null` (null until `unlockAudio()` ran from a user gesture). Ambient → "window" lowpass → master; music → master (not muffled). Master → limiter → destination and a MediaStreamDestination feeding a hidden `<audio>` for Media Session / background playback.

## Visual language
Night-first, the scene is the page. UI floats on it as glass: `bg-black/35 backdrop-blur-xl border border-white/10 rounded-2xl text-white/90`. Warm lamp accent `#ffc27a`, focus accent `#ff8f73`, break accent `#8fd3b0`. Big clock in a rounded geometric display face; text in Inter + Noto Sans TC. Motion: soft, 200–400 ms, honour `prefers-reduced-motion`.
