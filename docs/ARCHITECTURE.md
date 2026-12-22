# Architecture

[繁體中文](ARCHITECTURE_zhtw.md)

How Nook is put together, and why each piece is the way it is. For day-to-day rules and traps see
[DEVELOPING.md](DEVELOPING.md); for exactly which data lives where, [DATA.md](DATA.md).

## The pieces

```mermaid
flowchart LR
  subgraph Browser
    UI[Room UI<br/>React 19 + YunUI]
    Eng[Engines<br/>scene · audio · music]
    Dexie[(IndexedDB<br/>Dexie)]
    LS[(localStorage<br/>zustand persist)]
  end
  subgraph Server["Nook server (one Next.js process)"]
    API[Route handlers<br/>/api/*]
    Hub[Rooms hub<br/>in memory, SSE]
    Agent[Companion sessions<br/>Claude Agent SDK]
  end
  PG[(Postgres<br/>Drizzle)]
  CLI[Claude Code subprocess<br/>per session, own workspace]
  GW[Anthropic-compatible<br/>model gateway]
  Ext[Weather · maps · dictionaries<br/>calendars · web search]

  UI <--> Eng
  UI <--> Dexie
  UI <--> LS
  UI -- sync, state, study, agent --> API
  UI <-- live room events --> Hub
  API <--> PG
  Agent --> CLI --> GW
  API --> Ext
```

- **The browser does the room.** Scenes, sound, music, the timer, widgets, tasks and stats all run on the device
  and keep working offline and signed out. The server is not in the loop for anything you do every second.
- **One server process** serves the pages and the API, keeps live rooms in memory, and runs companion sessions. It
  is a single container next to Postgres; nothing else (no Redis, no queue) is required to self-host.
- **Postgres** holds accounts and the server copy of synced data, the study library, the companion's memory and
  workspace files, and site settings. Migrations run when the server starts.
- **The companion** is a real agent: each session is a Claude Code subprocess started by the Agent SDK, confined to a
  per-user workspace by hooks, talking to whatever Anthropic-compatible gateway the site (or the student's own key)
  points at.
- **Third parties are reached through the server** (weather, place names, dictionaries, web search, CalDAV), so they
  see the server, not the student. The exceptions are services where the student's own account is the point
  (Spotify, YouTube players). The Content-Security-Policy enforces the list.

## In the browser

| Area | Where | What it does |
|---|---|---|
| Shared state | `src/engines/bridge/store.ts` | Scene, weather, location, each ambient sound's level. Engines subscribe; the UI writes intent. |
| Scene engine | `src/engines/scene/` | Pixel-art sprite player on a canvas, photo/video scenes, generated gradients (Paper Shaders). Time of day and live weather change what is drawn. A quality level (`src/engines/quality.ts`) lowers frame rate and effects on weak machines. |
| Audio engine | `src/engines/audio/` | Ambient sounds synthesised with Web Audio (rain, fire, pencil, clock, train…), no samples to license. |
| Music | `src/engines/music/`, `src/features/music/` | Generated music (Tone.js), radio, YouTube and Spotify behind one "now playing" model that widgets and the system media controls read. |
| Timer | `src/features/timer/` | A store driven by timestamps (`endsAt`, `pausedAt`), so a suspended tab or a sleeping phone loses nothing; focus lock in `src/features/focus/`. |
| Local data | `src/lib/db/` | Dexie tables for subjects, tasks, exams and sessions; an outbox queues changes until `/api/sync` accepts them. `owner.ts` decides what is wiped when the account changes. |
| Interface | `src/features/room/`, `@yuhuanowo/yunui` | Every control comes from YunUI, the design system (`pnpm yunui:audit` enforces it). Text lives in `messages/` (next-intl). |

## On the server

| Area | Where | What it does |
|---|---|---|
| Auth | `src/lib/auth/` | Better Auth: email and password, Google, GitHub, Discord, any OIDC provider; roles and bans for the admin console. |
| Sync | `src/app/api/sync`, `src/lib/db/sync-core.ts` | Row-by-row sync with a server sequence number; each table's columns are declared once (`rowSchemas`) and checked by a test. |
| Rooms | `src/lib/rooms/hub.ts` | Who is in a room and what they are doing, pushed with server-sent events. Each member keeps their own timer; a group focus gives everyone one end time (each device converts it with its clock offset), plus cheers to one person, a campfire of the room's hours and a feed. |
| Study library | `src/lib/study/` | Reads PDFs, images and documents (vision model or local OCR with tesseract), indexes them for search, makes notes, quizzes and a mistakes book. |
| Companion | `src/lib/agent/` | Sessions, tools that see and change the room, memory, plans, file making (Word, slides, sheets, PDF), a sandboxed code runner (QuickJS in WASM). See [COMPANION.md](COMPANION.md). |
| Calendar | `src/lib/calendar/` | Two-way Google Calendar and CalDAV; credentials sealed at rest. See [CALENDAR.md](CALENDAR.md). |
| Safety | `next.config.ts`, `src/lib/net/`, `src/lib/rate-limit.ts` | CSP, cross-site write refusal, outbound requests that cannot reach private addresses, per-address rate limits, capped uploads. |

## Choices and why

| Choice | Instead of | Why |
|---|---|---|
| Device-first data (Dexie + sync) | Server-only | The room must open instantly, work offline and signed out, and a student's study log is theirs. The server copy exists for a second device. |
| One Next.js process, Postgres only | Separate API, Redis, queues | One container to self-host. Rooms and locks live in memory because there is one process; the docs say so for anyone scaling out. |
| Synthesised ambient sound | Recorded samples | No licences to track, tiny downloads, and every sound can change with the weather or the time. |
| Claude Agent SDK | A single chat-completion call | The companion has to plan, use tools, read files and keep working after the page closes; an agent loop with hooks gives that and lets the server confine it. |
| Anthropic-compatible gateway | One vendor's API | A school or a student can point Nook at whatever gateway they have, or bring their own key. |
| YunUI (`@yuhuanowo/yunui`), a pinned version from npm | Controls written in this repository | One set of components with its own tests and releases; a component is fixed there, and Nook takes it by raising the version. |
| Timestamps, not intervals, for the timer | Counting ticks | Browsers throttle and iOS suspends background pages; time computed from timestamps stays right. |

## Testing

- **Unit and integration** (vitest, `*.test.ts` next to the code): logic, stores, route guards, and repo rules such as
  every synced column being declared, every localStorage key being owned, every Markdown link resolving, and every
  dependency licence being reviewed.
- **End to end** (Playwright, `tests/e2e`): the room on a desktop and a phone-sized screen in Chromium, against a
  production build. Pull requests run the `@smoke` core flows; release tags (and a manual run) run the whole suite. Pushes to `main`
  rely on the pre-push hook (`pnpm check`) and deploy when the image builds.
- **Safari**: Apple-specific behaviour (picture in picture without Document PiP, no canvas `filter`, the focus lock) is
  checked in Playwright's WebKit by hand when it changes; [APPLE.md](APPLE.md) lists what only a real device can show.
