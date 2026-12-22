# Nook (窩)

[繁體中文](README_zhtw.md)

An immersive study room in the browser. Pick a scene that follows your time of day and the weather outside, mix
rain and a ticking clock, start a focus timer, and study alone or with friends. A study companion that is a real
agent reads your notes, makes quizzes, and keeps you on track.

**Live:** https://study.yuhuanstudio.com · **Licence:** [AGPL-3.0-or-later](LICENSE)

![The room: a scene, the clock and widgets](docs/images/room.png)

## What it does

- **A room that feels like a place.** Pixel-art, photo, video and generated scenes that change with the time of day
  and the live weather; your own pictures as scenes; a full-screen clock with several faces; widgets you arrange on a
  grid.
- **Focus, honestly counted.** Pomodoro and stopwatch timers driven by timestamps, so a sleeping phone loses nothing.
  Every stretch counts, split across days. A focus lock goes full screen, hides everything else, and makes giving up
  a deliberate act. Stats: daily goal, streaks, heatmap, hour-by-hour, per-subject goals, and a day's timeline of
  planned vs actual.

  ![The focus page: a pomodoro with the subject, the plan for the round and today's progress](docs/images/focus.png)

- **Sound.** Twenty ambient sounds and noises synthesised in the browser (no recordings), generated music, radio, YouTube and
  Spotify, all behind one "now playing" that the system media controls see.
- **Study tools.** Tasks, exams and subjects; a library that reads PDFs and scanned pages, then makes notes, quizzes
  and a mistakes book with spaced reminders; flashcards that look words up in dictionaries.
- **A companion that is a real agent.** Built on the Claude Agent SDK: it sees and changes the room through tools,
  asks before acting, remembers what you allow, works in its own folder, makes Word, slides, sheets and PDFs, and
  keeps working after you close the page. Works with any Anthropic-compatible gateway or your own key. It needs
  an account (a site can open it to guests with a per-address budget).
- **Together.** Rooms where everyone keeps their own timer and sees each other's; anyone can call a group focus that
  ends for everyone at the same moment, send a cheer to one person, and watch a shared campfire grow with the room's
  hours and a feed of who started and finished. Friends and groups with rankings, attendance and live status.
- **Yours.** The room works signed out and offline; signed in, data syncs across devices. Two-way Google Calendar and CalDAV.
  Export everything in one file. English and Traditional Chinese.
- **Runs anywhere.** One container and Postgres. An admin console for users, rooms, models, scene packs and site
  settings.

## Run it

**Self-host** with Docker Compose (details and the first admin account in [docs/DEPLOY.md](docs/DEPLOY.md)):

```sh
cp .env.example .env    # set POSTGRES_PASSWORD and BETTER_AUTH_SECRET
docker compose up -d --build
```

**Develop:**

```sh
pnpm install
cp .env.example .env.local   # optional: without a database, accounts and sync are off and everything else works
pnpm dev                     # http://localhost:3000
```

For Spotify sign-in open `http://127.0.0.1:3000` (Spotify rejects `localhost`).

## How it is built

Next.js 16 and React 19, TypeScript, Tailwind 4 and YunUI (our own design system, from npm), zustand and Dexie in the
browser, Postgres with Drizzle on the server, Better Auth, the Claude Agent SDK, vitest and Playwright.

The room runs on the device and works offline; the server holds what needs another person, a secret, or heavy work.
Why each piece was chosen, and how they fit: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

| Guide | For |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | The pieces, and why |
| [Developer guide](docs/DEVELOPING.md) | Rules and traps before your first change |
| [Where data lives](docs/DATA.md) | Device, server, third parties, and the tests that hold it |
| [Deployment](docs/DEPLOY.md) | Docker Compose and Dokploy |
| [Companion](docs/COMPANION.md) | The agent, its tools and its limits |
| [Calendar sync](docs/CALENDAR.md) | Google Calendar and CalDAV |
| [Admin console](docs/ADMIN.md) | Running a site |
| [Scene packs](docs/scene-packs.md) | Adding scenes to a site |
| [Apple devices](docs/APPLE.md) | What the web can and cannot do on iPhone, iPad and Mac |

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` / `pnpm build` | Development server / production build |
| `pnpm check` | Lint, types, formatting, YunUI audit, unit tests (the pre-push hook runs it) |
| `pnpm test` · `pnpm test:e2e` | Unit tests (vitest) · browser tests (Playwright; start the app first) |
| `pnpm licenses:check` · `pnpm licenses:report` | Every dependency under a reviewed licence · write them all to one file |

## Contributing

Issues and pull requests are welcome; read [CONTRIBUTING.md](CONTRIBUTING.md) first. Security problems: see
[SECURITY.md](SECURITY.md). Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Licence

Nook is free software under the [GNU Affero General Public License](LICENSE), version 3 or (at your option) any
later version: if you run a modified Nook for
others, you must offer them its source. Fonts, data and other material are credited in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); the container image also carries the licence of every package it
ships (`THIRD_PARTY_LICENSES.txt`).

The study companion uses the Claude Agent SDK, which is not open source: it is provided by Anthropic under its
[Commercial Terms](https://www.anthropic.com/legal/commercial-terms). Everything else in Nook works without it.
