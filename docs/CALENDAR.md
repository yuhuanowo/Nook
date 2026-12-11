# Calendar sync (two-way)

[繁體中文](CALENDAR_zhtw.md)

Settings → 帳號 → 行事曆. Needs an account (the data has to be on the server to sync with a calendar).

## What syncs

| Nook | Calendar |
|---|---|
| Exams | Timed events (2 hours by default; a length changed in the calendar is kept) |
| Tasks with a date | All-day events; a finished task gets "✓ " in front of its title |

Rules (`src/lib/calendar/engine.ts`, unit tested):
- Only one side changed → that side's version wins.
- Both changed → the more recent change wins.
- Deleted on one side → deleted on the other, unless the other side changed it since (an edit beats a delete, nothing is lost silently).
- **Nook only touches its own entries.** Events it creates carry a hidden marker (`nook=1` on Google, an `X-NOOK-ID` on CalDAV); your own events are never synced, changed or deleted.
- New events are brought in as exams / tasks **only from a calendar Nook made** (e.g. the old "窩 Nook" one). In a calendar of your own, other events are never imported.
- Disconnecting leaves the events already in the calendar where they are.

When it syncs: a few seconds after local changes reach the server, when you come back to the tab, every 5 minutes, and on 同步行事曆.

## Google Calendar

Google sign-in has to be set up first (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, see docs/DEPLOY.md). Then in Google Cloud:
1. APIs & Services → Library: enable **Google Calendar API**.
2. OAuth consent screen → Data access: add the scope `https://www.googleapis.com/auth/calendar`.
   While the app is in Testing, add people under Test users; making it public needs Google to review this scope.

Connecting asks for the calendar permission once more. Then, in settings:
- **寫入到 (write into)**: one of your own calendars (your main one by default).
- **在 Nook 顯示 (show in Nook)**: the calendars ticked here are shown read-only on the calendar widget (`/api/calendar/events`); they never become tasks.

No calendar is created for you; the "窩 Nook" calendar older versions made can be deleted from settings with one click. Moving the write target takes Nook's entries out of the old calendar first.

## iCloud and other CalDAV

- iCloud: Apple ID + an app-specific password (account.apple.com → Sign-In and Security → App-Specific Passwords).
- Fastmail, Nextcloud, Radicale…: server URL + username and password.
- Pick an existing calendar (Nook only touches its own events there) or let Nook make a "窩 Nook" calendar.
- The password is stored encrypted with AES-256-GCM under a key derived from `BETTER_AUTH_SECRET` (`src/lib/calendar/secret.ts`) and deleted on disconnect. **Changing `BETTER_AUTH_SECRET` makes stored passwords unreadable**; people have to reconnect.
- The server URL must be https and must not resolve to a private address (SSRF guard, `safe-url.ts`). To use a local Radicale in development set `NOOK_CALDAV_ALLOW_PRIVATE=1` in `.env.local` (never in production).

## Tests

```sh
# unit: rules, iCalendar, Google client (fake fetch)
pnpm test src/lib/calendar

# Google token lookup against the real database (needs DATABASE_URL)
pnpm vitest run src/lib/calendar/token.int.test.ts

# a real CalDAV server
docker run -d --name nook-radicale -p 5232:5232 -v "$PWD/radicale-config:/config:ro" tomsquest/docker-radicale
#   radicale-config/config: auth type = htpasswd, htpasswd_encryption = plain; users file: one line user:password
CALDAV_TEST_URL=http://localhost:5232 CALDAV_TEST_USER=… CALDAV_TEST_PASS=… pnpm test caldav
CALDAV_TEST_URL=http://localhost:5232 CALDAV_TEST_USER=… CALDAV_TEST_PASS=… pnpm exec playwright test calendar
```

The settings UI and the calendar widget are covered by `tests/e2e/calendar-google.spec.ts` with a faked server. A real Google account has to be tried by hand.
