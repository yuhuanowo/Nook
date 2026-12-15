# Changelog

All notable changes to Nook are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/). A release is a `vX.Y.Z` tag; the release workflow
builds the container image for it and publishes the notes below.

While Nook is `0.x`, a minor version may change configuration or the database schema; the notes say what to do.
Database migrations always run on start.

## [Unreleased]

The first public release. Nook is an immersive study room in the browser: a scene, a clock and a focus timer,
widgets, ambient sound and music, a study companion, a study library, a calendar, and rooms to study with others.

### Rooms and scenes

- Pixel-art, photographic and generated scenes that follow the time of day and the weather; scene packs an admin
  imports in /admin; your own pictures and videos as scenes (on the device, or in your account when signed in).
- A full-screen clock with faces, a focus timer with presets and sounds, widgets on a grid, and a StandBy view.
- Ambient mixer, generative music, radio stations, YouTube, and Spotify (Premium plays in the page).

### Study

- A study library: upload files (PDF, images, text), read scanned pages with a vision model or local OCR, and make
  notes, question packs, graded quizzes and a mistakes book (錯題本) with spaced reminders.
- Flashcards that look words up: English in the Free Dictionary, Chinese in the Ministry of Education's dictionary
  (via 萌典), otherwise the companion's model when signed in; the source is named on the card.
- Exams, tasks and subjects; statistics with a heatmap.

### Companion

- A study companion built on the Claude Agent SDK: it can see and change the room through tools, asks before
  acting, remembers what you allow, and runs long jobs in the background. Works with any Anthropic-compatible gateway;
  students can bring their own key. An admin picks which of the gateway's models are open to everyone, and can
  reload the list when a model is added at the gateway.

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

[Unreleased]: https://github.com/yuhuanowo/Nook/commits/main
