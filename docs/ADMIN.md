# Admin console (`/admin`)

[中文版](ADMIN_zhtw.md)

A separate page for the people who run the site. It isn't a tab in Settings.

## Who gets in

- An admin is anyone listed in `NOOK_ADMIN_EMAILS` (a comma list, checked on the server) or anyone given the **admin** role in `/admin` → 使用者.
- A banned account is never an admin.
- Everyone else gets a plain **404** for `/admin`: `src/proxy.ts` asks `/api/admin/whoami` before the page renders, and the page checks again.
- Every `/api/admin/*` route answers **403** to everyone else.

Roles and bans use Better Auth's admin plugin (`user.role`, `banned`, `ban_reason`, `ban_expires`, `session.impersonated_by`; migration `0010_admin`). The plugin refuses to create a session for a banned account, so a banned person can't sign in by any method. Banning also deletes their sessions at once.

## Sections

| Section | What it shows | What you can do |
|---|---|---|
| 總覽 | Users (total, new this week, signed in today); focus minutes today and this week; live rooms; study files and storage; companion use today. A 14-day chart of sign-ups and companion turns, a 14-day chart of focus minutes, the last server errors and failed background jobs. | — |
| 使用者 | A searchable, sortable list: sign-up, last seen, sign-in methods, synced rows, storage, companion use (30 days). A drawer per person: details, signed-in devices, groups, usage. | Sign out one device or all; ban (reason, 1/7/30 days or open-ended) and unban; set the role; reset today's companion quota; delete the account (type the email to confirm). |
| 讀書房與社群 | Live rooms (members, timer); groups (owner, members, weekly goal); friendships and pending requests. | Close a room (members are sent back to their own room); delete a group; remove a friendship. |
| 內容與儲存 | Storage used and the per-person limit; who uses the most; failed or stuck (10+ minutes) ingest jobs; every file with its status and how it was read (model or local OCR). | Read a file again; delete a file. **Site scenes:** import a scene pack (a `.zip`, see [scene-packs.md](scene-packs.md)), show or hide a scene, put the scenes in order, delete one. |
| 讀書夥伴 | Open models, the default and fast model, limits and per-user overrides, plus the usage overview. | Provided by the companion's admin module (see below). |
| 網站設定 | Registration, email sign-in, third-party providers (configured or not, each with its callback URL), the announcement, the maintenance notice, and what a new visitor starts with. | Toggle registration and email sign-in; publish or withdraw the announcement and the notice; choose the default scene and 主畫面 widgets. |
| 系統 | This build (commit, build time, uptime, Node); the database (latency, migrations applied vs shipped); the model gateway and which model fills each role; calendar sync health and failing links; background jobs; the last server warnings and errors (an in-memory buffer, cleared on restart). | — |
| 稽核紀錄 | Every admin action: who, when, what, and the target. | — |

## Site settings

Site settings are stored in the `site_settings` table. Environment variables are only the defaults: `NOOK_REGISTRATION=0` closes registration, `NOOK_EMAIL_LOGIN=0` turns email sign-in off entirely, and `NOOK_EMAIL_SIGNUP` opens or closes email sign-up (off by default without mail: nobody could confirm the address). The settings page shows how the site sends mail next to the email sign-up switch. A change takes effect within about 15 seconds, the length of the server's cache.

- **Registration closed** refuses both email sign-ups and the first sign-in with Google, GitHub or Discord, which would otherwise create an account. An address in `NOOK_ADMIN_EMAILS` is exempt only on a first sign-in through a provider that verified it; an email sign-up is refused like any other.
- **The announcement** appears at the top of everyone's room. People can dismiss it, and it shows again when its text changes.
- **The maintenance notice** takes the announcement's place while it is set.
- **The default scene and 主畫面 widgets** apply only to someone opening Nook for the first time.

## Password reset links

Someone who forgot their password and can't use "Forgot password?" (it needs mail: `RESEND_API_KEY` or `NOOK_SMTP_URL`) gets a link from an admin: `/admin` → Users → the person → **Create link**. The link works once, for one hour, and is shown once; it is not stored anywhere, and the audit log records only that it was made. Give it to the person yourself: anyone who has it can set a new password for that account, which also signs the account out everywhere.

## Sign-in limits, and the lockout they allow

Password sign-in counts wrong passwords per address: after 10 in 15 minutes that address can't sign in with a password for the rest of the 15 minutes, even with the right password and from anywhere. Each visitor (by IP) also has 90 password attempts per 15 minutes (a class can sit behind one school address), and reset, verification and sign-up mails have their own hourly limits (`src/lib/auth/mail-flows.ts`).

The trade-off: guessing a password from many machines at once doesn't work, but **anyone who knows someone's address can keep them out of password sign-in for 15 minutes at a time** by typing wrong passwords. Nook accepts that because the lock is short, says what is happening, and leaves the other ways in open: signing in with Google or GitHub isn't affected, and a reset link (from mail or from an admin, above) sets a new password, though signing in with it still waits out the window. The counts live in the server's memory, so a restart clears them; there is no button to clear one address. If someone is being kept out on purpose, the server log shows the requests and the visitor limit slows the one doing it.

## Audit

Every action writes one row to `admin_audit`: who did it, when, what, which target, and the details. Writing the audit row never undoes the action it records.

## The companion's part

The 讀書夥伴 section (`src/features/admin/console/Companion.tsx`) mounts `src/features/admin/CompanionAdmin.tsx` (設定) and `AiUsage.tsx` (用量); see docs/COMPANION.md. Who is an admin is decided in one place, `isAdmin` in `src/lib/auth/admin.ts`; `src/app/admin/_auth.ts` only wraps it for the console's APIs.
