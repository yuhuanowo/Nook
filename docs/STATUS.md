# Nook status

[繁體中文](STATUS_zhtw.md)

Last updated: 2026-12-11. Mapped to the sections of `../PLAN.md`. Day-to-day work is tracked in [TODO.md](TODO.md).

Legend: ✅ done · 🟡 partly done · ⬜ not started · 🔒 blocked (needs an account, credentials or a decision)

## Features

| PLAN | Item | Status | Notes |
|---|---|---|---|
| A | Scene engine | 🟡 | Pixel sprite engine, weather rain, light that follows local sunrise / sunset (blue hour, golden hour, day, night, blended by the sun's altitude), parallax, hotspots, presence lights. PLAN's WebGL relighting, mask pipeline and scene editor were not built (we went with ready-made pixel art). |
| A | Scenes | ✅ | 14 pixel scenes + minimal: 9 by 1041uuu (with the artist's permission), 5 CC0. Light pictures get dark text by day and white at night. |
| B | Layout and pages | ✅ | Floating toolbars and panels; four pages: 時鐘 (clock), 專注 (focus), 氛圍 (ambient: just the scene and a corner time), 主畫面 (a desktop for widgets, scrolls when full). Widgets beside the clock / timer take only the cells around it. |
| B | Widgets | ✅ | iPadOS / macOS style: long press lifts (a tap opens it), grid snapping, others make room while you drag, spring drop, edit mode, corner resize, gallery with every size, many copies of one widget, five looks (自動 / 毛玻璃 / 深色 / 主色 / 透明). 18 widgets: clock, focus timer, countdown, alarms, calendar, world clock, today, week, streak, current task, exams, sticky notes, weather (hourly + 5-day), now playing, soundscape, study together, quote, breathing. |
| C | Ambient sound | ✅ | Sound sources in the scene (name, toggle, volume), 14 synthesized sounds, presets, scene hotspots, Media Session, shareable mixes, sleep timer. |
| D | Music | ✅ | Generated music in 7 styles; Lofi Girl stations; any link (YouTube / YouTube Music, Spotify, SoundCloud, Apple Music, NetEase); Spotify full playback with your playlists, Liked Songs, recently played and search (Premium); the card follows Spotify on any device. Missing: Apple MusicKit (US$99). |
| E | Pomodoro | ✅ | endsAt timer, tab title, notifications, picture-in-picture, pick a task, note what you finished, keeps the screen awake. |
| F | Tasks, subjects, exams | ✅ | Today / later / someday, dates per task, carry-over, drag to reorder, estimates, subjects, exam countdown. |
| S | Settings | ✅ | Grouped cards (YunUI SettingsGroup): scene and weather, clock, look (24 accents, 12 schemes, surface tint, scene light), timer, alarms, stats, account, about. |
| F2 | Calendar two-way sync | 🟡 | CalDAV (iCloud etc.) done and tested end to end against Radicale. Google: write into a calendar of your own, show the ones you pick on the calendar widget; works in production up to the link, needs one manual run with a real account (see docs/CALENDAR.md). |
| G | Stats | ✅ | Today, streak, daily bars, subjects, 12-week heatmap, recent notes, weekly share card. |
| H | Accounts and sync | ✅ | Email + password and Google live in production; GitHub / Discord / any OIDC need their OAuth apps. Account page: profile, sync, sign-in methods, devices, connected services, delete. |
| I | Study together | ✅ | Rooms, shared pomodoro, presence lights, members, cheers, host picks the scene; friends, weekly ranking. |
| J | Groups and rankings | ✅ | Groups with invite codes, weekly goals, rankings. |
| K | AI study companion | ✅ | Agent SDK, can act on tasks / timer / sounds / scene, attachments, sign-in and a daily limit, works through a gateway (`ANTHROPIC_BASE_URL`). Live in production. Missing: tiered routing, memory distillation. |
| L | Collect and unlock | ⬜ | Too few scenes to lock any away yet. |
| M | PWA, shortcuts, i18n | 🟡 | Installable, offline cache, `?` shortcut sheet. Missing: English UI. |

## Deployment

| Item | Status | Notes |
|---|---|---|
| Production | ✅ | https://study.yuhuanstudio.com on Dokploy; every push to `main` builds, tests and redeploys. The server applies database migrations on start. |
| OAuth | 🟡 | Google live (still in Testing: add people as test users). Spotify app set. GitHub / Discord not set up. |

## Next

1. 專注 page redesign in the widget style (TODO M3).
2. Idle as StandBy (TODO M4).
3. English UI.
4. More scenes (local scenes already support GIF / video).

## Tests

- Unit: `pnpm test` (vitest, ~280; the real-CalDAV and real-database ones need `CALDAV_TEST_URL` / `DATABASE_URL`). YunUI's own: `pnpm --filter @yuhuanowo/yunui test` (457).
- Browser: `pnpm exec playwright test` (~66: widgets, pages, panels, tasks, alarms, sound, weather, accounts, calendar UI, Spotify library, music, study together, phone layout). Companion with a real model: `E2E_AI=1 pnpm exec playwright test companion`.
