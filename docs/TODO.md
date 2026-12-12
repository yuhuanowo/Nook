# Nook TODO (done in order; new requests go at the end, they don't interrupt)

[繁體中文](TODO_zhtw.md) — the Chinese file has the full original wording of every item.

Last updated: 2026-12-11. Done items are ticked.

## A. Existing problems (first)
- [x] A1 Clock digits shifted every second (stable animation and layout)
- [x] A2 Floating panel open / close / switch animations were disjointed (unified)
- [x] A3 Ambient mode couldn't be interacted with
- [x] A4 Spotify floating capsule was blank; checked spacing of every floating element

## B. 1041uuu artwork (with the artist's permission)
- [x] B1 From local-only to real scenes: public/scenes, CREDITS (artist, permission), scene definitions
- [x] B2 Full fit: scene light colour, phone / desktop framing, hotspots, presence lights, weather overlays, day / night

## G. Finishing (priority)
- [x] G1 Bottom-right panel switching: no shrink-then-grow, smooth; big panels don't fly in from the top left
- [x] G2 Stats heatmap (12 weeks): uneven columns, "0 分" in cells, horizontal scroll → a real heatmap
- [x] G3 Clock like RelaxingClock: timer layout, no outline shadow, drawn dot colon; plus dial styles, countdown, alarms (full screen, snooze, catch-up), reminders, pinned notes, network time, high contrast, clear data
- [x] G4 Accounts: avatar and rename (synced to room name), sync state and sync now, devices and sign out others, unlink, delete account, OAuth error text, toolbar account entry
- [x] G5 Spotify full control (volume, progress, shuffle, repeat, prev / next, cover, album, like, up next); YouTube card controls
- [x] G6 Faded cover art inside the player card (blurred, cross-fades on track change)
- [x] G7 Sign-in page /login (YunUI AuthShell + OAuthButtons); email sign-in on in production; Settings → Account only manages the account

## H. Consolidation (docs/archive/AUDIT-2026-12-06_zhtw.md)
- [x] H1 Account page "connected services": Spotify state / Premium / Client ID / sign in / re-auth; music panel shows only the state
- [x] H2 Name edited in one place (also signed out)
- [x] H3 Scenes only in the scene panel; Settings → scene and weather: follow reality / choose, location (my location or a city), rain sound with rain
- [x] H4 Clock style quick bar and settings share one component
- [x] H5 Clear data in the account danger zone; About only version, licences, shortcuts
- [x] H6 Notification permission only in Settings → timer
- [x] H7 One header for every panel
- [x] H8 The clock steps aside when a panel opens (desktop slides, phone fades)
- [x] H9 Scene sound hotspots (lofi.co style), every scene
- [x] H9b Spotify Client ID syncs with the Nook account
- [x] H9c Apple system Now Playing shows the real song and cover
- [x] H10 More generated-music styles and variation
- [x] H11 Spotify / YouTube cards tested (YouTube done; Spotify needs your account)
- [x] H19 Idle: seconds become a quiet "- -"
- [x] H20 Now playing stays (idle, panels open); the clock steps aside for the expanded player too
- [x] H21 Spotify's green empty middle: show the list's cover and name first
- [x] H12 Study companion: no-key message, sign-in only, daily use, base URL, attachments
- [x] H13 Migrations for persisted stores
- [x] H14 Existing lint errors
- [x] H15 Toolbar account icon
- [x] H16 ⌘K complete
- [x] H17 Phone pass over everything
- [x] H18 STATUS.md honest update

## I. Second pass (actually used and tested)
- [x] I1 Room timer: stuck at 00:00 up to 5 s, fixed 25 min → next phase within a second, host's settings
- [x] I2 Space after picking a task reopened the menu
- [x] I3 Idle greeting and date overlapped
- [x] I4 "What did you finish" vanished after 7 s and went nowhere → stays, ticks the task, the note shows in tasks and the companion
- [x] I5 Sign-in as a panel over the room
- [x] I6 Day / night switched abruptly → gradual

## C. Earlier requests still open
- [x] C1 OAuth: Google, GitHub, Discord + any OIDC (env vars); account page lists the available ones
- [x] C2 Account sync; friends, groups, weekly ranking, AI memory
- [x] C3 Music sources: YouTube / YouTube Music links, SoundCloud, Spotify / Apple Music / NetEase / Bandcamp embeds, Spotify SDK (Apple MusicKit pending the US$99 decision)
- [ ] C4 AI companion: model choice, streamed thinking, tiered routing (local command → fast model → deep model), memory distillation (attachments, base URL, sign-in and daily limit done in H12)
- [ ] C5 English UI (i18n)

## D. New features
- [x] D1 Generated backgrounds (Flocus style), redone to a wallpaper standard after the first pass was "colour blobs": eight scenes, each one fragment shader (`src/engines/scene/gradient/shaders.ts`; ids `gradient:<id>`) — 熱感 (domain-warped heat, inferno palette, isotherm terraces and contour lines), 熔岩燈 (smooth-min wax that merges and splits, lit from the bulb, rim and specular), 黃昏 (sky ramp, sun and halo, sun-lit clouds, three ridges in haze, a lake with the sun's glitter), 極光 (folding ribbons with a bright lower fringe, rays fading up into violet, twinkling stars, a ridge), 棉花 (pastel cumulus from smooth-min puffs, lit tops, lavender shadows; dark type by day), 雨夜玻璃 (rain on a window: bokeh lights at three depths, drops as lenses with a glint, sliding drops), 深海 (caustic net, god rays, motes), 主色 (layered wave hills in your accent). Palettes mixed in OKLab, lighting in linear light, film grain plus interleaved-gradient dither (no banding). Full resolution at up to 30 fps (measured: 30 fps for all eight on an M3 Max); a slow GPU steps down to 75 / 55 / 40 % without striping; stopped when hidden; 會動 off or reduced motion draws one frame. `--scene-bright` and the shade behind the clock come from the rendered pixels. Thumbnails are the real shader. Scene panel (top), ⌘K, scene widget, 隨機.
- [x] D2 Flocus's settings compared (its help pages; the app itself needs an account) and what fits Nook added: each page keeps its own scene (Flocus: a theme per mode); a new scene on every open and a 隨機 button (panel, settings, ⌘K); animated backdrops can be turned off; time presets (番茄鐘 25/5/15, 長專注 50/10/30, 52/17, 一集動畫 40/20 — Flocus's Pomodoro / 52-17 / Animedoro); the end-of-session sound (鈴, 木琴, 玻璃, 不響; previewed when picked; alarms always ring); the focus page's round markers (dots, flames, leaves, stars, hearts — Flocus's tally icon); your own greeting line. Not taken: Flocus's stopwatch / count-up timer mode (would change the shared room timer; left for later), uploading your own background to the account (Nook keeps local pictures on the device only).
- [ ] D3 City night skylines with live weather (procedural, after marianmeres/cityscape, MIT)
- [ ] D4 Ideas picked from Gemini: ghost lights (friends' past focus at this hour), site-wide sky resonance, focus-momentum adaptive sound and picture, lamp-lighting ritual, focus specimen cards, shared campfire, gentle nudges, time-capsule links and postcards
- [ ] D5 Peer-to-peer interaction (WebRTC data channel), the server only matches; more work on the device
- [ ] D6 iOS / iPadOS / macOS Safari: home-screen web app, push, badging, lock screen and Dynamic Island via Media Session, Screen Time alternatives

## F. Requested along the way
- [x] F1 (= H9) Scene sound sources were gone
- [x] F2 Music panel stations: cards with covers, now-playing state, previous / next
- [x] F3 (= H10) Richer generated music: more styles, instruments and sections

## E. Ongoing
- Performance: measure first-load size and re-renders with every change
- Every change: tests, YunUI audit, phone + desktop screenshots, commit

### J. Third round (user reports)
- [x] J1 Ambient card pushed off screen by the clock's step-aside → fixed; draggable, remembered, double-click resets, kept on screen
- [x] J2 Ambient card's button said "start focus" but started a break → says what it does; reset and skip while running
- [x] J3 System Now Playing: Spotify embed reports many times a second → coalesced per frame; 30 s silent track for Safari; re-claim the session on track change (to confirm on real Safari + Spotify)
- [x] J4 Widget system (@dnd-kit) with mouse, touch and keyboard dragging, remembered positions; fixed ⌘K "settings" commands closing settings
- [x] J4b iPadOS / macOS grid: snapping, grid shown while dragging, cells taken → swap or push
- [x] J4c iOS motion: lift with shadow, others make room while dragging, spring drop from the finger
- [x] J4d Full iOS / iPadOS / macOS: edit mode (long press, right-click, settings, ⌘K; jiggle, remove badge, gallery, done), small / medium / large layouts, right-click size and remove, spring animations
- [x] J5 Colours: all 24 YunUI accents, 12 schemes, surface tint
- [x] J6 Calendar two-way sync: Google Calendar and Apple (iCloud CalDAV); CalDAV done and tested, Google needs its OAuth app (docs/CALENDAR.md)

### K. Fourth round (walked through every screen)
- [x] K1 Blue focus ring around the settings dialog on open
- [x] K2 "Pin to screen" input too narrow
- [x] K3 Shortcut W for widget editing, listed in the shortcut sheet
- [x] K4 Tasks beyond today: later (by date), someday (no date), change a task's date, carry over unfinished ones
- [x] K5 Visual pass: frosted glass restored, text halo on light scenes, edit-mode badges on the corner curve, phone fixes, consistent player buttons, clean station names

### L. Fifth round (don't stop: refactor, complete)
- [x] L1 Re-check every ticked item by using it
- [x] L2 Widget settings page removed; options live on the widget (right-click / edit mode, iOS "Edit Widget")
- [x] L3 More widgets: weather, now playing, soundscape, countdown, next alarm, week, calendar, quote, study together
- [x] L4 Gallery redesign: browse by category, every size
- [x] L5 Settings redesign: grouped cards (iOS settings style)
- [x] L6 Resize by dragging the corner; the gallery shows each size separately

### M. Sixth round: pages and idle (left to me to decide)
- [x] M1 Ambient = just the scene: a corner time and date, and the player
- [x] M2 (agreed) Clock / focus / ambient keep their middle for the clock or timer; widgets only in the other cells. A fourth page 主畫面 (key 4) is a desktop for many widgets; every page has its own widgets. The grid fills the usable area, centred, cell size follows the window.
- [x] M3 Focus page: timer in the middle with controls; a progress line for this session, a dot per round before the long break, and what comes next ("then a 5-minute short break"); cards for current task and today
- [x] M4 Idle = StandBy: controls fade, every widget stays (an empty one too — hiding them read as a bug), they keep a faint card and keep only their words (shadowed), slightly dim; 22:00–6:00 the whole screen turns a dim red (設定 → 時鐘 → 夜間紅光, on by default)
- [x] M2b Widgets wider than the free cells beside the clock vanished → step down a size; still no room → listed in edit mode (move to 主畫面 / remove)
- [x] M2c Many copies of the same widget (iOS), each with its own size, place and options
- [x] M2d A single-size widget with no room got stuck (unseen, unremovable) → every widget has a small size; right-click "move to 主畫面"
- [x] M2e No cross-page gliding of the same widget
- [x] M2f Pixelify font scrolled the clock sideways → overflow-clip
- [x] M2g 主畫面 scrolls when full
- [x] M2h Hidden dock still hoverable in edit mode → visibility: hidden
- [x] M2i The whole page: no text selection (except fields), Nook's own right-click menu everywhere; menus no longer flash in a corner

## N. Widget system overhaul (2026-12-11)
- [x] N1 iOS interaction: long press (~0.45 s) lifts and starts edit mode; a tap opens what the widget shows; swipes scroll on phones; in edit mode a drag starts at once
- [x] N2 Looks: 預設 / 深色 / 主色 / 透明 (毛玻璃 folded into 預設 when the widgets moved back to YunUI surfaces, P1); one type scale; empty states with a glyph and one line of guidance
- [x] N3 Every widget redone with designed layouts per size (today, week, task, exams, notes, weather, now playing, sounds, countdown, alarms, calendar, clock, together, quote)
- [x] N4 New widgets: focus timer, world clock, streak heatmap, breathing

## O. Repository (2026-12-11)
- [x] O1 YunUI embedded as source (`vendor/yunui`, pnpm workspace) with `pnpm yunui:status / pull / push` to sync with the YunUI repo
- [x] O2 Clean-up: research images (106 MB) moved out of the repo, template SVGs, unused barrels / CSS / dependencies removed, docs in English with `_zhtw` twins

## P. Widgets back to YunUI, and the basics (2026-12-11)
- [x] P1 Design language: widgets are drifting away from YunUI (own rings, bars, heatmap, gradients). Rebuild the widget kit from YunUI's components and tokens; anything missing goes into `vendor/yunui` the YunUI way and is pushed upstream.
- [x] P2 Calendar widget basics: upcoming schedule shown properly, move between months, tap a date to see that day (exams, tasks, your calendar's events), back to today.
- [x] P3 Weather: say where it is (the real place name) and whether the location was found, denied or is a guess; a way to fix it from the widget.
- [x] P4 Go through every widget for missing basics (what a user expects it to do) and fix them.
- [x] P5 Now playing has the basics: where it plays from (generated · style, Lofi Girl, Spotify · device, a link), previous / next, a progress bar you can drag to seek (where the player allows it), shuffle / repeat / ♥ for Spotify played here, volume, switch the style or the station right on the widget, and start music from the widget when nothing plays (recently played links too).
- [x] P6 More widgets: to-do list (tick and add right there), subjects (a donut of time per subject, 7 / 30 days), habits (daily ticks, a week of dots, streaks), flash cards (make, flip, mark known), what you finished (each session's note), a day to count to, sun & moon (the sun's arc, daylight, the moon's phase drawn), scene (switch from the widget), friends this week (a ranking). Each checked at every size for overflow and overlap; their setup forms stay visible when the room goes idle.
- [x] P8 Now playing, again: the blurred cover behind the widget (like the player card), a thin scrubber that doesn't crowd the times (YunUI Slider size sm, also in the expanded players), style / station chips on one scrolling row, Spotify offered when nothing plays at every size.
- [x] P9 The floating player comes in four shapes (設定 → 外觀 → 音樂播放器): pill, card (cover, scrubber, transport over the blurred cover), bar (one line, a progress hairline), disc (the spinning cover with a progress ring). YouTube and pasted links keep their official player on screen and are only re-laid out.
- [x] P7 Gallery previews of widgets that keep their own data show sample data (habits, cards, a day to count to). Light theme: not applicable, the room is dark only.

## Q. Re-check of everything ticked (2026-12-11)
- [x] Q1 L–P walked through by an independent check at 1400×900, 1024×700 and on a phone; fixed what it found: the idle calendar lost its month grid; widgets cut off in short cells (small windows); 主畫面 filled from the right; streak labels collided and showed an opaque strip; 接下來 dates wrapped; weather never said location was denied; habits couldn't fix a past day; an out-of-date drag test; DEPLOY_zhtw.md; N2's wording
- [x] Q2 A–K: the whole e2e suite (75 tests) passes against a running database; settings tabs, every panel, ⌘K, ambient, /login and the phone pages screenshotted and looked at — nothing found broken
- [ ] Q3 Only checkable with real accounts or devices: Spotify Premium playback, Google sign-in / Calendar against a real Google app, macOS / iOS Safari Now Playing (J3), YouTube stations inside a real browser (the headless test browser can't play YouTube live streams)

## R. Round seven (user: plan shown wrong, flashes, sync, the companion; 2026-12-12)
- [x] R1 Spotify said 免費版 for a Premium account: since Feb 2026 Spotify no longer returns `product` on /me to development-mode apps, so "no field" read as free. The plan now comes from playback itself (the Web Playback SDK connects only for Premium; Spotify's own "Premium required" says free), remembered; before either it says nothing about the plan.
- [x] R2 No more flash of the initial state: the last answer is remembered (`src/lib/cache.ts`) and shown on the very first render, a fresh one replaces it in the background — who you are, what sign-in the site offers, the weather and forecast, calendar events and links, friends and groups, the Spotify profile and library, linked sign-ins, devices, companion memory. Signing out or switching accounts drops the previous account's copies. Settings panes' code loads when settings opens (no blank pane), widgets arrive with the clock instead of before it.
- [x] R3 Sync across devices: one old row that didn't fit the schema (a field added later) made the whole push fail, so nothing more ever synced from that device → missing fields get their defaults, a row that still doesn't fit is left out alone. And the room itself now follows the account (`/api/state`, `user_state`): widgets with their contents, look, alarms and pins, timer lengths, music choices, scene. Per device: the page you're on, volume, what's playing, a running countdown, a GPS position. A fresh browser never overwrites the room you built elsewhere.
- [x] R4 Companion rebuilt on YunUI's full agent chat: streamed thinking (ThinkingBlock), tool steps (AgentTimeline), Markdown / math / tables, a waiting row (new YunUI AgentLoading, ported from Beautiful UI in YunUI's own row style), choice questions (ApprovalQuestion via an ask_choice tool), @ to choose what it sees, / openers, model menu (server-allowed list, NOOK_AGENT_MODELS), 深入想, images (refused for models that can't read them), copy / retry / 👍👎, stats, plain error messages with retry; the conversation survives a reload. Answers stay in Traditional Chinese without mixed-in English. Still open in C4: tiered routing and memory distillation.

## S. Quality pass: what was shipped but not right (2026-12-12)
- [x] S1 API under bad input: /api/sync wrote one query per row (a first sync could be a thousand round trips) → one statement per table, duplicates in a push keep the newest; /api/state held to now+60s for a clock running ahead, 503 without a database (also /api/settings PATCH); /api/rooms and the room stream answer 503 with words when the server holds too many rooms (was a 500 / broken stream), and the lobby shows it (and says so when offline); /api/calendar/events downloaded every event of a linked CalDAV calendar for each month shown → asks for that month only. `tests/e2e/api.spec.ts`, a Radicale integration test.
- [x] S2 The clock page's widgets vanished at 1020–1060×680 and 1100×720 (the clock grew wider than the middle columns and reserved them all) → on pages with widgets the clock shrinks to leave a column free each side. With a panel open at 1024–1279 px the clock slid under the right-hand widgets → it scales down there. `tests/e2e/layout-fit.spec.ts`.
- [x] S3 A phone's clock page showed "N 個小工具這頁放不下" on every visit → 知道了 puts it away on that device until a different set doesn't fit.
- [x] S4 Browser date inputs ("年/月/日", ignoring the theme) → YunUI `DatePicker` (new, with `Calendar disabled(day)`) in the tasks panel, the 倒數日 widget and the exam form (with a time field); the 倒數日 placeholder was cut ("寒假、生日、比").
- [x] S5 Streak widget: medium cut off its bottom row and showed four always-empty weeks (drew 18 weeks, loaded 100 days); large drew tiny cells over an empty half and a clipped "12/" → weeks measured to fit square cells, exactly those days loaded; YunUI `Heatmap readout={false}` for short cards, compact labels skip the last two columns.
- [x] S6 加考試 on the exam widget opened the tasks panel and stopped → opens straight on a new exam; an empty large calendar offers 加考試 / 排任務; the signed-out friends widget has a 登入 button; ⌘K's footer says 1 2 3 4 (four pages) and ?; the sounds panel's sliders line up with 總音量 and show their level. `tests/e2e/exams.spec.ts`.
- [x] S8 More of the same pass: sign-in opened with a focus ring on ✕ (phones, before the form loaded) → the email field on desktop, the dialog on touch; the phone subject picker showed a stray glyph instead of 科目 (YunUI Combobox always padded 80 px for buttons it wasn't showing); the stats heatmap read "Unavailable" in English for future days; /api/week-card drew "Infinity 小時" for absurd numbers. e2e: a `pickDay` helper for the new date fields; the API test proves another account can't overwrite your rows.
- [ ] S7 Not done: YunUI changes (DatePicker, Calendar disabled, Heatmap readout, Combobox padding) are in `vendor/yunui` only — `pnpm yunui:push` after merging, and their WebKit / light-theme screenshots per YunUI's rules; native time inputs (alarms, exam time) remain.
