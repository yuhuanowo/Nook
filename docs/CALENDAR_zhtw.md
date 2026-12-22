# 行事曆同步（雙向）

[English](CALENDAR.md)

設定 → 帳號 → 行事曆。需要登入（資料要在伺服器上才能跟行事曆同步）。

## 同步什麼

| 窩 Nook | 行事曆 |
|---|---|
| 考試 | 有時間的事件（預設 2 小時；在行事曆改長度會保留） |
| 排了日期的任務 | 全天事件；做完了標題前面加「✓ 」 |

規則（`src/lib/calendar/engine.ts`，有單元測試）：
- 只有一邊改了 → 那邊的版本同步過去。
- 兩邊都改了 → 比較新的那次贏。
- 一邊刪了 → 另一邊也刪；但另一邊在那之後又改過，就保留（改動贏過刪除，不會默默弄丟）。
- **Nook 只動它自己的事件。** 它建立的事件帶有隱藏標記（Google 上是 `nook=1`，CalDAV 上是 `X-NOOK-ID`）；你自己的活動不會被同步、修改或刪除。
- 在 Nook 自己建的行事曆（例如舊版的「窩 Nook」）裡新增的事件 → 有時間的變考試、全天的變任務。寫入你自己的行事曆時，其他事件一律不匯入。
- 中斷連結 → 行事曆裡已經有的事件留著。

什麼時候同步：本機改動上傳到伺服器後幾秒、回到分頁時、每 5 分鐘、按「同步行事曆」。

## Google 行事曆

要先有 Google 登入（`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`，見 docs/DEPLOY.md），再在 Google Cloud：
1. 「API 和服務 → 程式庫」啟用 **Google Calendar API**。
2. 「OAuth 同意畫面 → 資料存取」加入範圍 `https://www.googleapis.com/auth/calendar`。
   測試階段要把使用者加進「測試使用者」；正式公開需要 Google 審查這個範圍。

使用者按「連結 Google 行事曆」會再同意一次行事曆權限。之後在設定裡選：
- **寫入到**：你自己的哪一個行事曆（預設主要行事曆）。
- **在 Nook 顯示**：勾選的行事曆以唯讀方式顯示在月曆小工具（`/api/calendar/events`），不會變成任務。

不會再自動建立新的行事曆；舊版建立的「窩 Nook」行事曆可以在設定裡一鍵刪除。改寫入別的行事曆時，會先把 Nook 的事件從舊的行事曆移走。

## iCloud 與其他 CalDAV

- iCloud：Apple ID ＋「App 專用密碼」（account.apple.com → 登入與安全性 → App 專用密碼）。
- Fastmail、Nextcloud、Radicale 等：伺服器網址＋帳號密碼。
- 可以選現有的行事曆（只動 Nook 自己的事件），或新增一個「窩 Nook」行事曆。
- 密碼用 `BETTER_AUTH_SECRET` 推出的金鑰以 AES-256-GCM 加密後存在資料庫（`src/lib/calendar/secret.ts`）；中斷連結就刪除。**換掉 `BETTER_AUTH_SECRET` 會讓已存的密碼失效**，使用者要重新連結。
- 伺服器網址必須是 https，而且不能解析到內部網路位址（防 SSRF，`safe-url.ts`）。開發時要連本機的 Radicale，在 `.env.local` 設 `NOOK_CALDAV_ALLOW_PRIVATE=1`（正式環境不要設）。

## 測試

```sh
# 單元：規則、iCalendar、Google 介接（假 fetch）
pnpm test src/lib/calendar

# Google 權杖查詢，對真的資料庫（需要 DATABASE_URL）
pnpm vitest run src/lib/calendar/token.int.test.ts

# 真的 CalDAV 伺服器
docker run -d --name nook-radicale -p 5232:5232 -v "$PWD/radicale-config:/config:ro" tomsquest/docker-radicale
#   radicale-config/config：auth type = htpasswd、htpasswd_encryption = plain；users 檔一行 user:password
CALDAV_TEST_URL=http://localhost:5232 CALDAV_TEST_USER=… CALDAV_TEST_PASS=… pnpm test caldav
CALDAV_TEST_URL=http://localhost:5232 CALDAV_TEST_USER=… CALDAV_TEST_PASS=… pnpm exec playwright test calendar
```

設定畫面和月曆小工具由 `tests/e2e/calendar-google.spec.ts` 用假的伺服器測；真的 Google 帳號要手動試一次。
