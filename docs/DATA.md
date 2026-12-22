# Where data lives

What stays on the device, what goes to the server, and what leaves for a third party. These are rules the code is
held to; tests enforce the ones marked **(tested)**. [中文](DATA_zhtw.md)

## The rules

1. **Personal study data is device-first.** Subjects, tasks, exams, focus sessions, sound mixes, custom scenes and
   room settings have their working copy on the device (IndexedDB and localStorage), and everything works signed
   out and offline. Signed in, the account owns them: the server keeps a copy so another device gets them, and
   signing out wipes the device (`src/lib/db/owner.ts`).
2. **The server holds only what needs it:**
   - another person: friends, groups, shared rooms;
   - a secret: your own model key, Google Calendar's grant, a CalDAV password (sealed in the database);
   - heavy work or a model: the study library (reading, OCR, search), the companion, transcription;
   - the site: settings, scene packs, the admin's audit log.
3. **The browser talks to Nook's server, not to third parties,** except where your own account with them is the
   point: Spotify (playback, its sign-in), and the YouTube / Spotify / SoundCloud players you choose. Everything else
   (weather, place names, city search, dictionaries, web search) goes through the server, so a third party sees the
   server, not you. The Content-Security-Policy (`next.config.ts`) allows only those hosts. **(tested:
   `tests/e2e/scene.spec.ts` city search; the CSP)**
4. **What is yours goes with you.** Every table with a `user_id` references the user and is deleted with the account
   **(tested: `src/lib/db/schema-ownership.test.ts`)**, and is either in the account export or excluded from it with a
   reason **(tested: `src/lib/account/export-spec.test.ts`)**. Secrets are never exported.

## Where each kind of data is

| Data | On the device | On the server | Source of truth | Sync |
|---|---|---|---|---|
| Subjects, tasks, exams, focus sessions, sound mixes | IndexedDB `nook` | `subjects`, `tasks`, `exams`, `focus_sessions`, `presets` | device; the account once signed in | `/api/sync`, row by row (`server_seq`), offline queue (`outbox`) |
| Room, widgets, alarms, timer settings, music choices, scene | localStorage (`nook-room`, `nook-widgets`, …) | `user_state` | the last change wins | `/api/state`; per-device fields stay local (`src/lib/db/state-sync.ts`) |
| Custom scenes (pictures, videos) | IndexedDB `nook-scenes` | `user_scenes`, `user_scene_blobs` | device; the account once signed in | `/api/scenes` |
| Study library (files, notes, quizzes, mistakes, sources, reminders) | — | `study_*`, `quiz_attempts` | server | needs an account (reading and search run there) |
| Companion conversations, memory, plan | last threads cached in localStorage | `companion_*`, `agent_memory` | server (signed out: this device only) | — |
| Your own model key, limits | — | `user_ai_settings` (sealed) | server | — |
| Calendars | — | `calendar_links` (password sealed), `calendar_items` | the calendar | two-way, `/api/calendar/sync` |
| Friends, groups | cached | `profiles`, `friendships`, `groups`, `group_members` | server | — |
| Shared rooms | — | in memory on the server (`src/lib/rooms/hub.ts`) | server, while the room is open | server-sent events |
| Spotify sign-in | localStorage (tokens never leave the device) | — | Spotify | — |
| Weather, place name | last answer cached | — | CWA / Open-Meteo / OpenStreetMap, asked by the server | — |

## What leaves for a third party

| Who | From | What they get | Why |
|---|---|---|---|
| The model gateway (`ANTHROPIC_BASE_URL`, or your own) | server | what the companion, OCR, search and transcription work on | the companion and the library |
| Spotify | browser | your Spotify sign-in and what you play | your Spotify account |
| YouTube, SoundCloud, Apple Music, NetEase | browser (their player) | that you play their link | the player you chose |
| Google Calendar, CalDAV server | server | the exams and plans you sync | your calendar |
| CWA, Open-Meteo | server | a location rounded to ~1 km (forecasts ~10 km), a typed city name | weather |
| OpenStreetMap Nominatim | server | a location rounded to ~1 km | the place's name |
| Free Dictionary, 萌典 | server | the looked-up word | flashcards |
| Tavily, Brave, Wikipedia | server | the companion's search query | web search |
| Resend, or your SMTP server | server | an address and a sign-in link | account mail |

## Running more than one server

Shared rooms (`src/lib/rooms/hub.ts`), rate limits (`src/lib/rate-limit.ts`) and the model list cache live in the
memory of one server process. Nook is meant to run as one instance; two behind a load balancer would split rooms and
limits between them.
