# Deploying Nook to Dokploy

(Chinese: [DEPLOY_zhtw.md](DEPLOY_zhtw.md))

## Quick start: Docker Compose

On any machine with Docker:

```sh
cp .env.example .env    # set POSTGRES_PASSWORD and BETTER_AUTH_SECRET at least; the file explains the rest
docker compose up -d --build
```

Nook is then on `http://localhost:3000` (set `NEXT_PUBLIC_APP_URL` to your public address before building).
Migrations run when the server starts. Without mail configured, email sign-up starts closed
(nothing could confirm an address), so for the first account add `NOOK_EMAIL_SIGNUP=1` to `.env`, sign up, make
yourself admin with `docker compose exec web node scripts/grant-admin.mjs you@example.com`, and close sign-up again
in /admin → 網站設定.

**Run one copy of the web service.** Live rooms, presence, rate limits and the companion's locks are kept in the
server's memory, so two replicas behind a load balancer would each see only half of them.

## Dokploy

The rest of this guide is how the project's own site runs. Target: `https://study.yuhuanstudio.com` on a self-hosted Dokploy instance. Two services: `postgres` (Postgres 17) and `web` (this Next.js app). TLS is terminated by Dokploy/Traefik; the app serves plain HTTP on port 3000.

Images are built by `.github/workflows/deploy.yml` on every push to `main` and pushed to GHCR:

- `ghcr.io/<owner>/<repo>:latest` and `:<sha>`: the runtime image (`web`).

Note: the GHCR path is lowercased by CI. Use the lowercase form (for example `ghcr.io/yuhuan/nook`) everywhere below.

## 1. Create the project

1. In Dokploy, create a project named `nook`.
2. Inside it, add a **Database → PostgreSQL** service named `postgres`.
   - Version: 17.
   - Database / user: `nook`. Set a strong password.
   - Do not expose a public port. The app reaches it over Dokploy's internal network.
   - Note the **internal host** Dokploy shows (usually the service name, e.g. `nook-postgres-xxxx`) and the internal port `5432`.

## 2. Create the web application

1. Add an **Application** named `web` in the same project.
2. Source: **Docker** → image `ghcr.io/<owner>/nook`, tag `latest`.
   - If the GHCR package is private, add GHCR registry credentials (a GitHub account and a PAT with `read:packages`) under Dokploy's Registry settings and select them here.
   - Alternative: Git source plus the repo's `Dockerfile`, build type Dockerfile. Either works; the GHCR image is what CI already builds.
3. Port: container port `3000`.
4. Environment variables (Environment tab). Use the values from `.env.example`:

   ```
   DATABASE_URL=postgres://nook:<password>@<postgres-internal-host>:5432/nook
   BETTER_AUTH_SECRET=<openssl rand -base64 32>
   BETTER_AUTH_URL=https://study.yuhuanstudio.com
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   GITHUB_CLIENT_ID=...
   GITHUB_CLIENT_SECRET=...
   ANTHROPIC_API_KEY=...
   CWA_API_KEY=...
   NEXT_PUBLIC_APP_URL=https://study.yuhuanstudio.com
   ```

   `NEXT_PUBLIC_APP_URL` is inlined at build time. Changing it later requires a rebuild with the matching build arg, not just a Dokploy env change.
   Do not set `HOSTNAME` or `PORT`; the image sets `HOSTNAME=0.0.0.0` and `PORT=3000`.

   **The companion (讀書夥伴)** runs the Claude Agent SDK's CLI inside the container. One key is enough; the rest are optional:

   | Variable | Default | What it does |
   |---|---|---|
   | `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN` | — | The key (the companion is off without one). |
   | `ANTHROPIC_BASE_URL` | Anthropic | An Anthropic-compatible gateway. |
   | `NOOK_AGENT_MODEL` | `claude-sonnet-5-5` | The main model (conversation, subagents). |
   | `NOOK_AGENT_MODELS` | every chat model | Models are discovered from the gateway's `/v1/models` (embedding, image and speech models skipped; cached an hour). Optional filter: `claude-*,gemini-*` offers only those, `-gpt-*` hides those. |
   | `NOOK_AGENT_FAST_MODEL` | picked from the discovered list (lite / haiku / mini / flash) | Nudges, distillation, titles, WebFetch summaries, the 記憶整理 subagent. Use a cheap fast model. |
   | `NOOK_AGENT_VISION_MODEL` | the chat model or another image-input model that passes a real read-back check | Reads scanned pages and photos (OCR); without one, local Tesseract (bundled, no network). `off` keeps OCR local. |
   | `NOOK_AGENT_EMBED_MODEL` | picked (`*embed*`, from the model list) | Meaning search over study materials and memory; without one, keyword search. |
   | `NOOK_AGENT_IMAGE_MODEL` | picked (`*image*`, from the model list) | Diagrams for study packs, behind approval. |
   | `NOOK_AGENT_ASR_MODEL` | picked (`whisper` / `transcribe`, from the model list) | Lecture recordings → transcripts; without one, recording upload is off. |
   | `NOOK_AGENT_TTS_MODEL` | picked (`tts` / `speech`, from the model list) | Reads cards aloud; without one, the browser's voice. |
   | `NOOK_AGENT_FALLBACK_MODEL` | the next offered model | Used when the main one is overloaded. |
   | `NOOK_AGENT_DAILY_LIMIT` / `NOOK_AGENT_DAILY_USD` | 40 / 0.5 | Per person per day on Nook's key: turns and spend (from the SDK's cost reports). First defaults only: an admin changes them in /admin (stored in `site_settings`), with per-person overrides. People on their own key have no limit. |
   | `NOOK_SCHEDULER` | on | The once-a-minute check for the reminders students turned on (每日回顧, 每週計畫檢查, 複習提醒). `0` turns it off; reminders then run when the student next opens Nook. |
   | `NOOK_ADMIN_EMAILS` | — | Comma list of admin emails (case-insensitive, checked on the server). Admins get the companion's admin pieces in /admin: open models, default and fast model, limits, per-person overrides, usage across everyone. |
   | `NOOK_AGENT_NUDGE_LIMIT` | 12 | Nudges per person per day. |
   | `NOOK_AGENT_SESSION_USD` | 3 | Spend cap per conversation session (`maxBudgetUsd`). |
   | `NOOK_AGENT_MAX_TURNS` | 60 | Most steps in one turn (`maxTurns`). |
   | `NOOK_RUNNER` | *(empty)* | The companion's sandbox: `unix:/run/nook/runner.sock`. Empty = no shell. See "The companion's sandbox". |
   | `NOOK_AGENT_MAX_LIVE` | 6 | Sessions kept running at once (each is a CLI process, ~100–150 MB); idle ones close after 15 minutes and resume from the database. |
   | `NOOK_AGENT_DIR` | `/tmp/nook-agent` | Scratch space for the CLI (its working folder and config). Must be writable by the `nextjs` user; nothing there needs to survive a deploy, since sessions are mirrored to Postgres. |
   | `NOOK_SEARCH_PROVIDER` + `NOOK_SEARCH_KEY` / `NOOK_SEARCH_URL` | Wikipedia | Web search for models whose provider has no `web_search`: `tavily` or `brave` (key), or `searxng` (URL). Unset: Wikipedia's own search API (no key; the query goes to Wikipedia, results are labelled 維基百科). `none` turns it off. |
   | `NOOK_PROVIDER_WEB_SEARCH` | learned | `0`: never use the provider's own web search; `1`: always offer it. |
   | `NOOK_AGENT_REQUIRE_LOGIN=0` | login required | Let signed-out visitors talk to it (per-IP hourly budget, `NOOK_AGENT_HOURLY_LIMIT`). |

   Web search: on Anthropic's API the provider's own `web_search` is used. Through a gateway it is offered next to Nook's `search_web`, and the first time it fails with "does not support … web_search" that model is remembered as without it (until a restart) and the companion is told to use `search_web`. Nothing is sent just to find out. Set `NOOK_PROVIDER_WEB_SEARCH` when you know, and `NOOK_SEARCH_PROVIDER` for a better backend than Wikipedia.

   **Admin console** (`/admin`, see [ADMIN.md](ADMIN.md)):

   | Variable | Default | What it does |
   |---|---|---|
   | `NOOK_ADMIN_EMAILS` | — | Comma list of emails that are admins. Without it, only people given the admin role in `/admin` are (so set it at least once). |
   | `RESEND_API_KEY` | — | Optional outgoing mail through [Resend](https://resend.com) (an API key; `NOOK_MAIL_FROM` must be on a domain verified there). Used over SMTP when both are set. Same effects as below. |
   | `NOOK_EMAIL_SIGNUP` | on with mail, off without | New accounts by email + password. Without mail nothing confirms an address, so anyone could sign up with someone else's: it is off unless you set `1`. `/admin` → 網站設定 overrides it. |
   | `NOOK_SMTP_URL` | — | Optional outgoing mail (`smtp://user:pass@host:587`, `smtps://…` for implicit TLS). With it (or Resend): "Forgot password?" on the sign-in form (one-hour, single-use link), a confirmation mail at sign-up, and a listed admin address may be signed up (it counts only once confirmed). Without it none of these are offered; an admin creates a reset link in `/admin` → Users instead. In development without it, mail is printed to the log. |
   | `NOOK_MAIL_FROM` | `no-reply@<host of BETTER_AUTH_URL>` | The sender of those mails, e.g. `Nook <no-reply@nook.example.com>`. |
   | `NOOK_REGISTRATION=0` | open | Initial value of 「開放註冊」; once changed in `/admin` the database wins. |
   | `NOOK_ADMIN_TZ` | `UTC` | The time zone `/admin` counts days in (an IANA name such as `Asia/Taipei`). |
   | `NOOK_SOURCE_URL` | the upstream repo | Settings → About links here for the source. Nook is AGPL-3.0: a site running modified code must point it at that code. |

   The CI passes the commit as the build arg `NOOK_GIT_SHA`, shown in `/admin` → 系統.

5. Music library (optional, for self-hosted tracks): add a Dokploy **Volume / Mount** of a named volume or host path at `/app/public/music/files`. This keeps the tracks out of the image.

## 3. Domain and HTTPS

1. In the `web` application, open **Domains** and add `study.yuhuanstudio.com`.
   - Container port: `3000`.
   - HTTPS: on. Certificate: Let's Encrypt.
2. Point DNS for `study.yuhuanstudio.com` at the Dokploy host (A record, or the CNAME Dokploy shows).
3. Wait for the certificate to issue, then open `https://study.yuhuanstudio.com` and confirm it loads.

## 4. Configure OAuth callbacks

Set these redirect URIs exactly (they must match `BETTER_AUTH_URL`):

| Service | Where | Redirect URI |
| --- | --- | --- |
| Google (sign-in + Calendar) | Google Cloud Console → APIs & Services → Credentials → OAuth client (Web) | `https://study.yuhuanstudio.com/api/auth/callback/google` |
| GitHub | GitHub → Settings → Developer settings → OAuth Apps | `https://study.yuhuanstudio.com/api/auth/callback/github` |
| Discord (optional) | Discord Developer Portal → OAuth2 | `https://study.yuhuanstudio.com/api/auth/callback/discord` |
| Spotify | Spotify Developer Dashboard → app → Redirect URIs | `https://study.yuhuanstudio.com/spotify-callback` |

Google, extra steps for Calendar sync:

1. **APIs & Services → Library**: enable **Google Calendar API**.
2. **OAuth consent screen → Scopes**: add `https://www.googleapis.com/auth/calendar` (Nook asks for it only when you connect Google Calendar in 設定 → 帳號).
3. While the app is in **Testing**, add your own Google account under **Test users**. Otherwise Google refuses the sign-in.

Spotify: the Client ID is public. Put it in the `web` service's **Environment** in Dokploy as `SPOTIFY_CLIENT_ID=...` (`NEXT_PUBLIC_SPOTIFY_CLIENT_ID` also works). The server reads it at run time (`/api/site-config`), so a redeploy is enough and no rebuild is needed. It is only a default: in Development mode Spotify lets in just the users you list under **User Management** (5 at most since February 2026, and the app's owner needs Premium), and there is no API to read that list. Anyone else can bring their own app (free, a few minutes) in 設定 → 帳號, which walks them through it and offers a prompt to paste to their own AI; their own Client ID always wins over the site's, and someone who signs in through the site's app without being listed is told so (Spotify answers 403) and offered their own. Playback in the browser needs Premium.

Apple Calendar (iCloud) needs no server setup: each user connects with their Apple ID and an app-specific password in 設定 → 帳號. The password is stored encrypted with a key derived from `BETTER_AUTH_SECRET`. **Changing `BETTER_AUTH_SECRET` signs everyone out and makes stored calendar passwords unreadable**, so set it once.

**Never set `NOOK_CALDAV_ALLOW_PRIVATE` in production.** It lets CalDAV URLs point at private addresses and is only for testing against a local server.

## 5. Database tables (automatic)

The `web` server brings the database up to date every time it starts (`src/instrumentation.ts` → `src/lib/db/migrate.ts`, applying `drizzle/*.sql`). There is no separate migration service. In the `web` logs look for:

- `[db] ✓ <host>:5432/nook 資料表已是最新（共 N 次變更）`: done.
- `[db] ✗ … （ENOTFOUND）…`, `（28P01）…` and so on: the line says why (wrong host, wrong password, database not running…). The site still starts; accounts and sync stay off until it's fixed. Fix the env var and redeploy.

A lock makes concurrent starts safe. `NOOK_AUTO_MIGRATE=0` turns it off.

## 6. Wire up automatic redeploys

1. In the `web` application in Dokploy, open **Deployments → Webhook** and copy the webhook URL.
2. In the GitHub repo, go to **Settings → Secrets and variables → Actions → New repository secret**. Name it `DOKPLOY_WEBHOOK_URL` and paste the URL.
3. Optional: under **Variables**, add `NEXT_PUBLIC_APP_URL` (default `https://study.yuhuanstudio.com`) if it ever changes.

After this, each push to `main` builds and pushes the image, then calls the webhook (the checks run before the push, in the pre-push hook; the whole test suite runs for a release tag). Dokploy pulls `:latest` and redeploys. If the secret is empty, the redeploy step is skipped and you redeploy from the Dokploy UI.

A release with schema changes needs nothing extra: the new `web` applies them when it starts.

## Local parity

```sh
cp .env.example .env   # fill in secrets; set POSTGRES_PASSWORD
docker compose up -d --build
```

This runs the same `runner` image with a `postgres:17-alpine` service and named volumes `pgdata` and `music`. The app is at `http://localhost:3000`.

## Troubleshooting

- **Healthcheck failing:** the image checks `http://127.0.0.1:3000/api/health` with wget (it answers 503 when the database is down). Check `docker logs` for startup errors, most often a missing env var.
- **`DATABASE_URL` errors:** confirm the host is the Postgres service's internal name, not `localhost`.
- **OAuth `redirect_uri_mismatch`:** the callback URLs in step 4 must match `BETTER_AUTH_URL` exactly.
- **Client shows the wrong origin:** `NEXT_PUBLIC_APP_URL` is baked at build time; rebuild the image.

## The companion's sandbox

With it the companion can run Bash, Python, Node and a browser, so skills that bring programs work. It is a container of its own (`runner/`): no network, no secrets, no database; each person's commands run as a separate system user, with limits on time, processes, memory and file size, and the only way in is a unix socket. `docker compose up` starts it with the rest. On Dokploy:

1. Create the folder on the host: `mkdir -p /opt/nook-runner`.
2. Add a **Compose** service whose file is `runner/docker-compose.yml` (image `ghcr.io/<owner>/nook-runner`, built by `.github/workflows/runner.yml`) and deploy it. The image is about 4 GB; it may use 2 GB of memory (`RUNNER_MEMORY`) and 2 CPUs (`RUNNER_CPUS`).
3. In the `web` service add a **bind mount** from `/opt/nook-runner` to `/run/nook`, set `NOOK_RUNNER=unix:/run/nook/runner.sock`, and redeploy. Both must be on the same host.
