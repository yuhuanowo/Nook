# 把 Nook 部署到 Dokploy

（英文版：[DEPLOY.md](DEPLOY.md)）

## 快速開始：Docker Compose

任何裝了 Docker 的機器：

```sh
cp .env.example .env    # 至少設定 POSTGRES_PASSWORD 和 BETTER_AUTH_SECRET；其他項目檔案裡有說明
docker compose up -d --build
```

接著開 `http://localhost:3000`（要對外的話，建置前把 `NEXT_PUBLIC_APP_URL` 設成你的網址）。
資料表會在伺服器啟動時自動建立。沒設定寄信時，email 註冊預設是關的（沒辦法確認信箱是誰的），所以第一個帳號要先在 `.env` 加上 `NOOK_EMAIL_SIGNUP=1`，註冊後用
`docker compose exec web node scripts/grant-admin.mjs you@example.com` 把自己設成管理員，再到 /admin → 網站設定把註冊關掉。

**web 服務只能跑一份。** 一起讀的房間、誰在線上、流量限制和夥伴的鎖都放在伺服器記憶體裡，開兩份放在負載平衡後面，各自只會看到一半。

## Dokploy

下面是本專案自己的網站怎麼部署。目標：自架 Dokploy 上的 `https://study.yuhuanstudio.com`。兩個服務：`postgres`（Postgres 17）和 `web`（這個 Next.js app）。TLS 由 Dokploy／Traefik 處理，app 本身在 3000 埠提供一般 HTTP。

每次推到 `main`，`.github/workflows/deploy.yml` 會建置映像檔並推上 GHCR：

- `ghcr.io/<owner>/<repo>:latest` 和 `:<sha>`：執行用的映像檔（`web`）。

注意：CI 會把 GHCR 路徑轉成小寫。下面所有地方都用小寫（例如 `ghcr.io/yuhuan/nook`）。

## 1. 建立專案

1. 在 Dokploy 建一個叫 `nook` 的專案。
2. 在裡面新增 **Database → PostgreSQL** 服務，名稱 `postgres`。
   - 版本：17。
   - 資料庫／使用者：`nook`，設一組強密碼。
   - 不要開公開埠。app 透過 Dokploy 的內部網路連過去。
   - 記下 Dokploy 顯示的 **internal host**（通常是服務名稱，例如 `nook-postgres-xxxx`）和內部埠 `5432`。

## 2. 建立 web 應用程式

1. 在同一個專案新增 **Application**，名稱 `web`。
2. 來源：**Docker** → 映像檔 `ghcr.io/<owner>/nook`，tag `latest`。
   - 如果 GHCR 套件是私人的，到 Dokploy 的 Registry 設定加入 GHCR 憑證（GitHub 帳號加一個有 `read:packages` 的 PAT），再在這裡選它。
   - 另一個做法：Git 來源加上 repo 裡的 `Dockerfile`，建置類型選 Dockerfile。兩種都可以；CI 本來就會建 GHCR 映像檔。
3. 埠：容器埠 `3000`。
4. 環境變數（Environment 分頁），值參考 `.env.example`：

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

   `NEXT_PUBLIC_APP_URL` 會在建置時寫死。之後要改，必須用對應的 build arg 重新建置，只改 Dokploy 的環境變數沒有用。
   不要設 `HOSTNAME` 或 `PORT`；映像檔已經設好 `HOSTNAME=0.0.0.0` 和 `PORT=3000`。

   **讀書夥伴**在容器裡執行 Claude Agent SDK 的 CLI。只要一把金鑰就能用，其他都可以不設：

   | 變數 | 預設 | 作用 |
   |---|---|---|
   | `ANTHROPIC_API_KEY` 或 `ANTHROPIC_AUTH_TOKEN` | — | 金鑰（沒有就關閉夥伴） |
   | `ANTHROPIC_BASE_URL` | Anthropic | 相容 Anthropic 的閘道 |
   | `NOOK_AGENT_MODEL` | `claude-sonnet-5-5` | 主要模型（對話、子代理） |
   | `NOOK_AGENT_MODELS` | 所有聊天模型 | 模型從閘道的 `/v1/models` 自動找（略過 embedding、生圖、語音模型，快取一小時）。可選的篩選：`claude-*,gemini-*` 只提供這些，`-gpt-*` 隱藏這些 |
   | `NOOK_AGENT_FAST_MODEL` | 從找到的清單挑（lite／haiku／mini／flash） | 主動提醒、整理記憶、標題、WebFetch 摘要、記憶整理子代理；用便宜的快速模型 |
   | `NOOK_AGENT_VISION_MODEL` | 聊天模型或其他通過實測（讀回測試圖）的看圖模型 | 讀掃描檔和照片（OCR）；沒有就用本機 Tesseract（內建、不連網）。設成 `off` 只用本機辨識 |
   | `NOOK_AGENT_EMBED_MODEL` | 自動挑（`*embed*`，看模型清單） | 讀書資料和記憶的語意搜尋；沒有就用關鍵字 |
   | `NOOK_AGENT_IMAGE_MODEL` | 自動挑（`*image*`，看模型清單） | 複習包的示意圖，先問 |
   | `NOOK_AGENT_ASR_MODEL` | 自動挑（`whisper`／`transcribe`，看模型清單） | 上課錄音 → 逐字稿；沒有就不能上傳錄音 |
   | `NOOK_AGENT_TTS_MODEL` | 自動挑（`tts`／`speech`，看模型清單） | 唸單字卡；沒有就用瀏覽器的聲音 |
   | `NOOK_AGENT_FALLBACK_MODEL` | 下一個可用模型 | 主要模型過載時用 |
   | `NOOK_AGENT_DAILY_LIMIT`／`NOOK_AGENT_DAILY_USD` | 40／0.5 | 用 Nook 金鑰時每人每天：次數與花費（依 SDK 回報的費用）。只是第一次的預設：管理員在 /admin 改（存在 `site_settings`），也能替個人設定。用自己金鑰的人不受限 |
   | `NOOK_SCHEDULER` | 開 | 每分鐘檢查學生打開的提醒（每日回顧、每週計畫檢查、複習提醒）。設 `0` 關掉；提醒改在學生下次打開 Nook 時跑 |
   | `NOOK_ADMIN_EMAILS` | — | 管理員的 email，逗號分隔（不分大小寫，在伺服器檢查）。管理員在 /admin 看得到夥伴的管理：開放哪些模型、預設和快速模型、額度、個人設定、所有人的用量 |
   | `NOOK_AGENT_NUDGE_LIMIT` | 12 | 每人每天的主動提醒數 |
   | `NOOK_AGENT_SESSION_USD` | 3 | 每個對話 session 的花費上限（`maxBudgetUsd`） |
   | `NOOK_AGENT_MAX_TURNS` | 60 | 一輪最多幾步（`maxTurns`） |
   | `NOOK_RUNNER` | （空） | 夥伴的沙盒：`unix:/run/nook/runner.sock`。空的就沒有 shell。見「夥伴的沙盒」。 |
   | `NOOK_AGENT_MAX_LIVE` | 6 | 同時開著的 session 數（每個是一個 CLI 程序，約 100–150 MB）；閒置 15 分鐘關閉，下次從資料庫接回 |
   | `NOOK_AGENT_DIR` | `/tmp/nook-agent` | CLI 的暫存空間（工作資料夾與設定）；`nextjs` 使用者要能寫入。不需要跨部署保存，session 會鏡像到 Postgres |
   | `NOOK_SEARCH_PROVIDER`＋`NOOK_SEARCH_KEY`／`NOOK_SEARCH_URL` | 維基百科 | provider 沒有 `web_search` 時的搜尋：`tavily` 或 `brave`（金鑰），或 `searxng`（網址）。不設定：用維基百科自己的搜尋 API（不用金鑰；查詢會送到維基百科，結果標「維基百科」）。設 `none` 關掉 |
   | `NOOK_PROVIDER_WEB_SEARCH` | 用了才知道 | `0`：不用 provider 自己的搜尋；`1`：一律提供 |
   | `NOOK_AGENT_REQUIRE_LOGIN=0` | 要登入 | 讓沒登入的人也能用（每個 IP 每小時有上限，`NOOK_AGENT_HOURLY_LIMIT`） |

   網路搜尋：用 Anthropic 官方 API 時直接用 provider 的 `web_search`。透過閘道時會跟 Nook 的 `search_web` 一起提供；第一次用就回「does not support … web_search」的話，這個模型就記成沒有（到重啟為止），並告訴夥伴改用 `search_web`。不會為了測試而送任何請求。知道答案就設 `NOOK_PROVIDER_WEB_SEARCH`；想要比維基百科好的搜尋就設 `NOOK_SEARCH_PROVIDER`。

   **管理後台**（`/admin`，見 [ADMIN_zhtw.md](ADMIN_zhtw.md)）：

   | 變數 | 預設 | 作用 |
   |---|---|---|
   | `NOOK_ADMIN_EMAILS` | — | 管理員的 Email，逗號分隔。沒設的話，只有在 `/admin` 被設成管理員的人才是（所以至少要設一次）。 |
   | `RESEND_API_KEY` | — | 選用，用 [Resend](https://resend.com) 寄信（API 金鑰；`NOOK_MAIL_FROM` 要是在 Resend 驗證過的網域）。兩種都設時用 Resend。效果和下面一樣。 |
   | `NOOK_EMAIL_SIGNUP` | 有寄信就開，沒有就關 | 能不能用 Email＋密碼註冊新帳號。沒有寄信就沒辦法確認信箱是本人的，任何人都能用別人的 Email 註冊，所以預設關閉，設 `1` 才開。`/admin` → 網站設定 可以改。 |
   | `NOOK_SMTP_URL` | — | 選用的寄信設定（`smtp://user:pass@host:587`，隱式 TLS 用 `smtps://…`）。設了之後（或用 Resend）：登入表單有「忘記密碼？」（一小時有效、只能用一次的連結）、註冊時寄確認信，列在管理員名單的信箱也能註冊（確認後才算管理員）。沒設就都不提供，改由管理員在 `/admin` → 使用者 產生重設連結交給對方。開發時沒設的話，信件會印在伺服器日誌。 |
   | `NOOK_MAIL_FROM` | `no-reply@<BETTER_AUTH_URL 的主機>` | 這些信的寄件人，例如 `Nook <no-reply@nook.example.com>`。 |
   | `NOOK_REGISTRATION=0` | 開放 | 「開放註冊」的初始值；在 `/admin` 改過之後以資料庫為準。 |
   | `NOOK_ADMIN_TZ` | `UTC` | `/admin` 計算「一天」用的時區（IANA 名稱，例如 `Asia/Taipei`）。 |
   | `NOOK_SOURCE_URL` | 上游 repo | 設定 → 關於 的「原始碼」連到這裡。Nook 採用 AGPL-3.0：網站跑的是修改過的程式碼，就要指向那份程式碼。 |

   CI 會把 commit 用 build arg `NOOK_GIT_SHA` 傳進去，顯示在 `/admin` → 系統。

5. 曲庫（選用，放自己的音樂檔）：在 Dokploy 加一個 **Volume / Mount**，把 named volume 或主機路徑掛到 `/app/public/music/files`。這樣音樂檔不會進到映像檔裡。

## 3. 網域與 HTTPS

1. 在 `web` 應用程式打開 **Domains**，新增 `study.yuhuanstudio.com`。
   - 容器埠：`3000`。
   - HTTPS：開。憑證：Let's Encrypt。
2. 把 `study.yuhuanstudio.com` 的 DNS 指向 Dokploy 主機（A 記錄，或 Dokploy 顯示的 CNAME）。
3. 等憑證核發好，打開 `https://study.yuhuanstudio.com` 確認能載入。

## 4. 設定 OAuth 回呼網址

下面的 redirect URI 要一字不差（必須跟 `BETTER_AUTH_URL` 一致）：

| 服務 | 在哪裡設 | Redirect URI |
| --- | --- | --- |
| Google（登入＋行事曆） | Google Cloud Console → APIs & Services → Credentials → OAuth client（Web） | `https://study.yuhuanstudio.com/api/auth/callback/google` |
| GitHub | GitHub → Settings → Developer settings → OAuth Apps | `https://study.yuhuanstudio.com/api/auth/callback/github` |
| Discord（選用） | Discord Developer Portal → OAuth2 | `https://study.yuhuanstudio.com/api/auth/callback/discord` |
| Spotify | Spotify Developer Dashboard → app → Redirect URIs | `https://study.yuhuanstudio.com/spotify-callback` |

Google 行事曆同步還要多做幾步：

1. **APIs & Services → Library**：啟用 **Google Calendar API**。
2. **OAuth consent screen → Scopes**：加入 `https://www.googleapis.com/auth/calendar`（只有在 設定 → 帳號 連結 Google 行事曆時，Nook 才會要求這個權限）。
3. app 還在 **Testing** 狀態時，把自己的 Google 帳號加到 **Test users**，否則 Google 會拒絕登入。

Spotify：Client ID 是公開的。在 Dokploy 的 `web` 服務 **Environment** 設 `SPOTIFY_CLIENT_ID=...`（`NEXT_PUBLIC_SPOTIFY_CLIENT_ID` 也可以）。伺服器在執行時讀取（`/api/site-config`），所以重新部署就好，不用重新建置。它只是預設值：Development 模式下，Spotify 只讓 **User Management** 裡列出的使用者登入（2026 年 2 月起最多 5 人，而且 App 的擁有者要有 Premium），而且沒有 API 能讀這份名單。其他人可以在 設定 → 帳號 用自己的 App（免費，幾分鐘），那裡有一步步的教學，也能複製一段話去問自己的 AI；自己的 Client ID 一定優先於網站的。透過網站的 App 登入但不在名單上的人（Spotify 回 403），會被告知並引導改用自己的。在瀏覽器裡播放需要 Premium。

Apple 行事曆（iCloud）不需要伺服器設定：每個使用者在 設定 → 帳號 用 Apple ID 和 App 專用密碼連結。密碼會用 `BETTER_AUTH_SECRET` 衍生的金鑰加密保存。**更改 `BETTER_AUTH_SECRET` 會讓所有人登出，而且已存的行事曆密碼會無法解密**，所以設好一次就不要再改。

**正式環境絕對不要設 `NOOK_CALDAV_ALLOW_PRIVATE`。** 它允許 CalDAV 網址指向內網位址，只用來在本機測試伺服器。

## 5. 資料表（自動）

`web` 每次啟動都會把資料庫更新到最新（`src/instrumentation.ts` → `src/lib/db/migrate.ts`，套用 `drizzle/*.sql`）。沒有另外的 migration 服務。在 `web` 的日誌找：

- `[db] ✓ <host>:5432/nook 資料表已是最新（共 N 次變更）`：完成。
- `[db] ✗ … （ENOTFOUND）…`、`（28P01）…` 等等：那一行會寫原因（主機錯、密碼錯、資料庫沒在跑…）。網站還是會啟動，但帳號和同步會關閉，直到修好為止。改好環境變數再重新部署。

有鎖保護，多個實例同時啟動也安全。`NOOK_AUTO_MIGRATE=0` 可以關掉自動更新。

## 6. 設定自動重新部署

1. 在 Dokploy 的 `web` 應用程式打開 **Deployments → Webhook**，複製 webhook 網址。
2. 到 GitHub repo 的 **Settings → Secrets and variables → Actions → New repository secret**，名稱 `DOKPLOY_WEBHOOK_URL`，貼上網址。
3. 選用：如果 `NEXT_PUBLIC_APP_URL` 會改，在 **Variables** 加上它（預設 `https://study.yuhuanstudio.com`）。

設好之後，每次推到 `main` 會建置並推映像檔，再呼叫 webhook（檢查在推之前由 pre-push hook 跑；完整測試在打發布 tag 時跑），Dokploy 會拉 `:latest` 重新部署。如果 secret 是空的，就會跳過重新部署這一步，改從 Dokploy 介面手動部署。

有資料表變更的版本不用多做什麼：新的 `web` 啟動時會自己套用。

## 本機對照

```sh
cp .env.example .env   # 填好密鑰，設 POSTGRES_PASSWORD
docker compose up -d --build
```

這會用同一個 `runner` 映像檔，加上 `postgres:17-alpine` 服務和 named volume `pgdata`、`music`。app 在 `http://localhost:3000`。

## 疑難排解

- **Healthcheck 失敗：** 映像檔用 wget 檢查 `http://127.0.0.1:3000/api/health`（資料庫連不上時會回 503）。看 `docker logs` 找啟動錯誤，最常見的是少了某個環境變數。
- **`DATABASE_URL` 錯誤：** 確認主機是 Postgres 服務的內部名稱，不是 `localhost`。
- **OAuth `redirect_uri_mismatch`：** 第 4 步的回呼網址必須跟 `BETTER_AUTH_URL` 完全一致。
- **前端顯示錯誤的網址：** `NEXT_PUBLIC_APP_URL` 是建置時寫死的，要重新建置映像檔。

## 夥伴的沙盒

有了它，夥伴能執行 Bash、Python、Node 和瀏覽器，帶程式的技能才跑得起來。它是獨立的容器（`runner/`）：沒有網路、金鑰和資料庫；每個人的指令用不同的系統使用者執行，時間、程序數、記憶體、檔案大小都有上限；唯一的入口是一個 unix socket。`docker compose up` 會一起啟動。在 Dokploy 上：

1. 在主機建資料夾：`mkdir -p /opt/nook-runner`。
2. 新增一個 **Compose** 服務，檔案用 `runner/docker-compose.yml`（映像檔 `ghcr.io/<owner>/nook-runner`，由 `.github/workflows/runner.yml` 建置），然後部署。映像檔約 4 GB，最多用 2 GB 記憶體（`RUNNER_MEMORY`）和 2 顆 CPU（`RUNNER_CPUS`）。
3. 在 `web` 服務加一個 **bind mount**，把 `/opt/nook-runner` 掛到 `/run/nook`，設定 `NOOK_RUNNER=unix:/run/nook/runner.sock`，重新部署。兩個服務要在同一台主機。
