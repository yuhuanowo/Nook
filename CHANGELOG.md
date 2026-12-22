# Changelog

All notable changes to Nook are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/). A release is a `vX.Y.Z` tag; CI runs the whole test
suite for it and, only if everything passes, publishes the container image and the notes below.

A major version may change configuration; the notes say what to do. Database migrations always run on start.

## [Unreleased]

## [1.0.0] - 2026-12-22

Nook is an immersive study room in the browser: a scene, a clock and a focus timer,
widgets, ambient sound and music, a study companion, a study library, a calendar, and rooms to study with others.

### Rooms and scenes

- Pixel-art, photographic and generated scenes that follow the time of day and the weather; scene packs an admin
  imports in /admin; your own pictures and videos as scenes (on the device, or in your account when signed in).
- A full-screen clock with faces, a focus timer with presets and sounds, widgets on a grid, and a StandBy view.
- Ambient mixer with twenty sounds synthesised in the browser (rain, fire, pencil, clock, library, train, city, fan…),
  generative music, radio stations, YouTube, and Spotify (each listener can bring their own Spotify app).
- Picture in picture with the clock and progress over a blurred scene; the timer follows its play and pause.
- A quality level that lowers frame rate and effects on machines without a GPU, set automatically or by hand.
- On Apple devices in the browser: home-screen icon, app badge with minutes left, media controls, and a guide to
  Guided Access and Shortcuts focus modes (docs/APPLE.md).

### Study

- A study library: upload files (PDF, images, text), read scanned pages with a vision model or local OCR, and make
  notes, question packs, graded quizzes and a mistakes book (錯題本) with spaced reminders.
- Flashcards that look words up: English in the Free Dictionary, Chinese in the Ministry of Education's dictionary
  (via 萌典), otherwise the companion's model when signed in; the source is named on the card.
- Exams, tasks and subjects, with a day plan to set against what actually happened.
- Pomodoro and stopwatch timers; every stretch of focus counts, split across study days (which start at an hour you
  choose); add, edit or delete past sessions.
- A focus lock: full screen, everything else hidden, shortcuts off, leaving is counted and noted on return, and
  giving up means holding a button. Optional pause after being away, and a "still there?" check.
- Statistics: a daily goal, streaks, rest days and achievements, week and month views with the previous period,
  a heatmap, an hour-by-hour chart, per-subject goals, and a record of each day.
- Rooms where everyone keeps their own timer. Anyone can call a group focus of 25 or 50 minutes that ends for
  everyone at the same moment, and late arrivals are invited to join; cheers to one person; a campfire that grows
  with the room's hours today; a feed of who came, started and finished.
- Friends and groups with today / week / month rankings and attendance.

### Companion

- A study companion built on the Claude Agent SDK: it can see and change the room through tools, asks before
  acting, remembers what you allow, and runs long jobs in the background. Works with any Anthropic-compatible gateway;
  students can bring their own key. Every model runs at its own size (what it reads and writes, from the gateway's list)
  and only Claude is charged at Claude's prices. An admin picks which of the gateway's models are open to everyone, and can
  reload the list when a model is added at the gateway.

- How long it thinks first is a slider: off (really off), low, medium, high, max.
- It reads PDFs with their pages as pictures, so circuits, graphs and formulas count, and makes handouts, Word files, slides
  and spreadsheets, with figures taken from the student's own slides.
- A computer of its own, optional (`runner/`, `NOOK_RUNNER`): Bash, Python, Node and a browser in a container without
  network or secrets.
- The student's own skills, made for Claude Code, work as they are: started with `/name` and arguments, several at once, or
  picked by the companion when their description fits. A `SKILL.md`, a `.zip` or `.skill` of a folder, or a whole repository.
- What it says it did is checked against what ran; work that stops halfway is sent on, and work left unfinished is said to be.

### Accounts and data

- Signed out, everything stays on the device. Signed in, the account owns the data and the device is a cache:
  sign-out clears it, and a different account never inherits it.
- Email and password, Google, GitHub, Discord and any OIDC provider. Password recovery and email verification
  by mail (Resend or SMTP); without mail, an admin can make a one-time reset link, and email sign-up stays off
  unless the admin opens it (nothing would confirm the address).
- Download everything as one file: the account as a zip, the device as JSON.
- Google Calendar and CalDAV, with credentials encrypted at rest.

### Running it

- An admin console at /admin: users, roles and bans, community rooms, storage, site settings, models, scene packs
  and an audit log.
- One container (Next.js standalone) and Postgres; `/api/health` checks the database.
- Security: a content security policy, cross-site write refusal, outbound requests that can't reach private
  addresses, capped uploads, a per-address limit that understands a CDN in front, and an allowlisted environment for
  the companion's subprocess.

[1.0.0]: https://github.com/yuhuanowo/Nook/releases/tag/v1.0.0
