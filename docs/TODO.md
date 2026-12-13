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
- [x] C4 → replaced by section T (the companion as a real agent).
- [ ] C5 English UI (i18n)

## D. New features
- [x] D1 Generated backgrounds (Flocus style), abstract only — soft, grainy colour fields that drift, nothing depicted (the literal second pass read as AI wallpaper and was dropped). Drawn by Paper Shaders' MeshGradient (`@paper-design/shaders-react`, Apache-2.0; ~8 KB gzipped, loaded only with a generated scene; credited in THIRD_PARTY_NOTICES.md and Settings → 關於) after a side-by-side against v1 and our own v3 shader showed it clearly better for every mood. Eight moods with curated colours and their own composition (frame, rotation, distortion, swirl): 熱感, 棉花 (pastel by day with dark type, lavender at night), 熔岩燈, 極光, 深海, 黃昏, 夜霧, 主色 (from the accent). Kept: brightness measured from the drawn pixels for StandBy and the clock's shade, fewer pixels when frames drop, still with 會動 off or reduced motion, stops when hidden, a grey veil when it rains. Saved choices of removed presets (絲綢, 抹茶, 雨夜玻璃) move to the closest mood. Plus 「流動」: four of v1's flow gradients the user liked, back exactly as they looked (same shader, colours, half-resolution softness and pace) — 流金, 粉雲, 潮汐, 流色 (the 主色) — now with brightness measured from the drawn pixels, a pixel fallback, still on reduced motion, stopped when hidden. The scene panel groups them: 「柔光」 (Paper) and 「流動」 (v1).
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
- [x] M4 Idle = StandBy: controls fade, every widget stays (an empty one too — hiding them read as a bug), they keep a faint card and keep only their words (shadowed), slightly dim. (A 22:00–6:00 dim-red screen copied from Apple StandBy was removed on 2026-12-12: it looked bad and people dislike it on the iPhone too.)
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

### T. Companion agent (docs/COMPANION.md)
- [x] T1 Server threads and messages (migrations 0005, 0006); the companion is one long-lived Claude Agent SDK session per thread (streaming input), mirrored to Postgres (SessionStore) and resumed after restarts and on other devices; the two-way tool bridge (`tool_call` → `/api/agent/tool`, 15 s timeout, run registry); read and act tools that return real results; undo for every act.
- [x] T2 Memory: profile kinds (fact / preference / goal), episodes, distillation with the fast model (SDK structured output; after 20 quiet minutes, on the next visit, and in the PreCompact hook), recall (Postgres full-text + CJK pieces), 設定 → 帳號 → 讀書夥伴記得的事 (facts, episodes, plan, follow-ups; each erasable).
- [x] T3 Plans: `save_plan` / `get_plan` / `mark_plan_progress`, the 規劃師 subagent, behind / today status.
- [x] T4 Noticing: the observer (session done, break over, first open, evening review, exam without a plan, streak at risk, follow-ups, plan task done), `/api/agent/nudge` gate (rules → fast model, may stay silent), the bubble by the dock icon, nudges in the thread and in the SDK session, 安靜 / 偶爾 / 常常.
- [x] T5 Interface: one of the tool panels (same material and place, 520 px wide, content-sized, above the dock on phones too; the clock gives way), thread switcher, YunUI message composition, one "想了 N 秒 · 做了 N 件事" row with 復原, approvals and questions (ApprovalQuestion), live checklist, citations, hover actions, stats in a tooltip, one-line composer with one "看得到" popover, empty state from real data, 從這裡分岔.
- [x] T6 Routing and budgets: obvious commands run locally (no model, no quota) and are recorded in the thread and session; daily turns and spend from the SDK's cost reports; nudge budget; per-session `maxBudgetUsd`; `fallbackModel`.
- [x] T7 Built on the SDK's own capabilities (matrix in COMPANION.md): subagents (規劃師、家教、記憶整理), hooks, `canUseTool` approvals, AskUserQuestion, task list, WebFetch, provider web search when the model has it, else `search_web` (tavily / brave / searxng), study skills as an SDK plugin (/計畫 /拆任務 /考我 /解釋 /回顧), prompt suggestions, permission modes.
- [x] T9 Model roles (chat, fast, vision, embedding, image, transcription, speech) from `/v1/models` plus endpoint probes, env overrides, shown in settings with what's missing; study materials (B1): 資料夾 panel, PDF / PPTX / DOCX / images, OCR of scans and handwriting as a background job (per-page engine and confidence): the vision model after a real read-back check (qwen passes), local Tesseract when none verifies or a page fails, keyword + embedding search, `list_materials` / `read_material` / `search_materials`, recall by meaning, read-aloud with browser fallback. Real-gateway tests: OCR of a scanned page and a handwritten photo, embeddings.
- [x] T11 Keys and usage: bring your own key (sealed, masked, SSRF-guarded, tested against /v1/models; the session, model list, roles, OCR, embeddings and background jobs run on it; no quota; failures say so with 改用 Nook 提供的), admin pieces for /admin (open models, default and fast model, limits, per-person overrides, usage across everyone with a daily chart) behind `NOOK_ADMIN_EMAILS`, the 用量 section (today / month by model, Nook's vs own key, quota left), the `ai_usage` ledger with per-turn shares of the SDK's running totals.
- [x] T12 What the student keeps (B2): notes and study packs (Markdown with math and tables, sources; viewer, Markdown export, print to PDF), interactive quizzes (YunUI QuizCard, server-side grading, short answers by the fast model, answer key withheld until handed in), 錯題本 (graduates after two right answers; review quiz from it), flashcards into the 單字卡 widget with undo, 資料夾 tabs.
- [x] T13 Background work (B3): `start_study_job` runs long study work (packs, notes, quizzes from several files) as a job with its own SDK query and the shared study tools; steps and progress in the thread; result message in the thread and the live session told; the bubble says when it's done, also after a reload. Also: a chosen model that isn't offered any more is said (a notice in the composer and in the thread), not quietly swapped; 錯題 typeset with inline KaTeX.
- [x] T14 Scheduled reminders (B4): opt-in 每日回顧 / 每週計畫檢查 (fast model, counted against the quota on Nook's key, plain numbers when out of it) and 複習提醒 (spaced repetition for mistakes, weak 單字卡; no model); a minute tick in the server plus a catch-up on the next visit; delivered once as the bubble with a one-tap action and as a nudge in the thread.
- [x] T15 Research (B5): keyless Wikipedia search when no provider is set; cite every web claim; `save_source` keeps a page per subject (server fetch with the SSRF guard and redirect re-checks, Readability text, searchable and embedded), 資料夾 → 來源. Also: reminders use the IANA time zone (daylight saving), and an empty day's 每日回顧 is one plain line without a model.
- [x] T16 Polish: CJK-friendly bold/italic in YunUI's Markdown (`**連鎖律（Chain Rule）**是…`); readable source tiles under replies; a reply waiting on the gateway shows 正在想 → 閘道回應很慢，還在等… → 閘道沒有回應（524），正在重試第 n 次… (thinking time no longer counts the wait; the empty waiting state showed nothing before); Wikipedia titles in zh-TW; the weather widget's temperature from the forecast before the live reading arrives.
- [ ] T10 Needs the gateway: image generation (gpt-image-2 is listed but returns 502), a transcription provider behind `/v1/audio/transcriptions` and a speech provider behind `/v1/audio/speech` (both 503 today); the recording path is written but unexercised.
- [ ] T8 Needs a real account or setting: provider web_search on the gateway (the yuhuanstudio provider says no today), a search backend key, Claude models on the gateway (rate-limited until 2027-01-01).

## U. YunUI conventions audit (2026-12-12)
- [x] U1 Brand and provider marks were hand-drawn SVGs or bare glyphs (sign-in methods, Google/iCloud calendars, Spotify, Apple Music). YunUI gained `BRAND_ICONS` (Spotify, Apple Music, YouTube, YouTube Music, SoundCloud, Bandcamp, 網易雲音樂, iCloud, Apple, Google Calendar; Simple Icons, CC0) plus `IconTile` / `BrandTile`, YunUI's rounded-square tile; Nook uses them everywhere a mark sits in a list.
- [x] U2 YunUI `ConnectedAccountRow` showed a provider glyph in a ringed circle: now the rounded-square tile (photos stay round).
- [x] U3 Saved music links and the music widget's recent links show the service's mark in a tile (a generic link glyph before); the widget's start chips and the gallery's widget icons use the same rounded-square shape.
- [x] U4 Hand-rolled progress bars (friends ranking, the card player) and pulse placeholders (Spotify player) → YunUI `Progress` / `Skeleton`.
- [ ] U5 Not changed, on purpose: avatars of people stay round (YunUI `Avatar`); the round sign-in buttons are YunUI `OAuthButtons`' own design; the on-scene progress line on the focus page and the disc player's corner buttons follow their round, on-scene context. The companion's step labels showing raw tool ids for unknown tools is left to the companion worker (src/features/agent).

## V. Admin console (2026-12-13)
- [x] V1 `/admin`, its own page (YunUI Sidebar): 總覽, 使用者, 讀書房與社群, 內容與儲存, 讀書夥伴, 網站設定, 系統, 稽核紀錄. Admins = `NOOK_ADMIN_EMAILS` or the admin role; everyone else gets a real 404 (proxy) and 403 from every admin API. docs/ADMIN.md.
- [x] V2 Roles and bans through Better Auth's admin plugin (migration 0010): ban with a reason and an optional length signs the person out everywhere and refuses every sign-in; unban; set role; sign out one device or all; reset today's companion quota; delete an account (type its email).
- [x] V3 Community and content: close a live room (members are sent home), delete a group, remove a friendship; study files with status and OCR engine, retry or delete, failed/stuck ingest jobs, storage per person against the limit.
- [x] V4 Site settings in the database over env defaults: registration and email sign-in (enforced in Better Auth hooks, also for first OAuth sign-ins), an announcement and a maintenance notice shown in the room, the default scene and 主畫面 widgets for new visitors.
- [x] V5 System: build commit and time (CI passes `NOOK_GIT_SHA`), DB latency and migrations applied vs shipped, the gateway's model roles, calendar sync health, background jobs, a tail of server warnings and errors. Audit log of every admin action.
- [x] V6 The 讀書夥伴 section mounts CompanionAdmin (設定) and AiUsage (用量); its changes are audited (改夥伴設定, 改個人夥伴額度). One `isAdmin` rule in `src/lib/auth/admin.ts` (email list or admin role, never banned). Local and unspecified device addresses read 本機; a drawer opens without a focus ring on ×. Impersonation is deliberately not offered.
