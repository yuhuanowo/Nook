# 架構

[English](ARCHITECTURE.md)

Nook 由哪些部分組成，以及每個部分為什麼這樣做。日常的規則和踩過的坑在 [DEVELOPING_zhtw.md](DEVELOPING_zhtw.md)；
每種資料確切放在哪裡，在 [DATA_zhtw.md](DATA_zhtw.md)。

## 組成

```mermaid
flowchart LR
  subgraph 瀏覽器
    UI[房間介面<br/>React 19 + YunUI]
    Eng[引擎<br/>場景 · 音效 · 音樂]
    Dexie[(IndexedDB<br/>Dexie)]
    LS[(localStorage<br/>zustand persist)]
  end
  subgraph Server["Nook 伺服器（單一 Next.js 程序）"]
    API[Route handlers<br/>/api/*]
    Hub[房間中樞<br/>記憶體、SSE]
    Agent[夥伴 session<br/>Claude Agent SDK]
  end
  PG[(Postgres<br/>Drizzle)]
  CLI[Claude Code 子程序<br/>每個 session 一個、各自的工作區]
  GW[相容 Anthropic 的<br/>模型閘道]
  Ext[天氣 · 地圖 · 字典<br/>行事曆 · 網路搜尋]

  UI <--> Eng
  UI <--> Dexie
  UI <--> LS
  UI -- 同步、狀態、讀書、夥伴 --> API
  UI <-- 房間即時事件 --> Hub
  API <--> PG
  Agent --> CLI --> GW
  API --> Ext
```

- **房間在瀏覽器裡跑。** 場景、聲音、音樂、計時器、小工具、任務和統計都在裝置上運作，離線、沒登入也能用。每一秒都在發生的事情不經過伺服器。
- **一個伺服器程序**負責頁面和 API、把一起讀的房間放在記憶體裡、執行夥伴的 session。它是一個容器加上 Postgres；自架不需要其他東西（沒有 Redis、沒有佇列）。
- **Postgres** 存帳號、同步資料在伺服器的那份、讀書資料庫、夥伴的記憶和工作區檔案、網站設定。資料表遷移在伺服器啟動時自動執行。
- **夥伴是真正的 agent：** 每個 session 是 Agent SDK 啟動的 Claude Code 子程序，用 hook 限制在該使用者的工作區裡，連到網站（或學生自己的金鑰）指定的、相容 Anthropic 的模型閘道。
- **第三方服務都經過伺服器**（天氣、地名、字典、網路搜尋、CalDAV），所以第三方看到的是伺服器，不是學生。例外是本來就要用學生自己帳號的服務（Spotify、YouTube 播放器）。Content-Security-Policy 強制這份清單。

## 瀏覽器端

| 區塊 | 位置 | 做什麼 |
|---|---|---|
| 共用狀態 | `src/engines/bridge/store.ts` | 場景、天氣、地點、每種環境音的音量。引擎訂閱它，介面只寫入意圖。 |
| 場景引擎 | `src/engines/scene/` | canvas 上的像素圖播放器、照片／影片場景、生成的漸層（Paper Shaders）。時段和即時天氣會改變畫面。畫質等級（`src/engines/quality.ts`）在效能弱的機器上降低幀率和特效。 |
| 音效引擎 | `src/engines/audio/` | 用 Web Audio 即時合成的環境音（雨、火、鉛筆、時鐘、火車…），沒有需要授權的音檔。 |
| 音樂 | `src/engines/music/`、`src/features/music/` | 生成音樂（Tone.js）、電台、YouTube 和 Spotify，統一成一個「正在播放」，小工具和系統的媒體控制都讀它。 |
| 計時器 | `src/features/timer/` | 以時間戳記（`endsAt`、`pausedAt`）驅動的 store，分頁被暫停、手機睡著都不會掉時間；專注鎖定在 `src/features/focus/`。 |
| 本機資料 | `src/lib/db/` | 科目、任務、考試、專注紀錄的 Dexie 資料表；outbox 把變更排隊直到 `/api/sync` 收下。`owner.ts` 決定換帳號時要清掉什麼。 |
| 介面 | `src/features/room/`、`@yuhuanowo/yunui` | 所有控制項都來自設計系統 YunUI（`pnpm yunui:audit` 強制）。文字放在 `messages/`（next-intl）。 |

## 伺服器端

| 區塊 | 位置 | 做什麼 |
|---|---|---|
| 登入 | `src/lib/auth/` | Better Auth：Email 與密碼、Google、GitHub、Discord、任何 OIDC；後台用的角色與停權。 |
| 同步 | `src/app/api/sync`、`src/lib/db/sync-core.ts` | 以伺服器序號逐列同步；每張表的欄位只宣告一次（`rowSchemas`），由測試檢查。 |
| 房間 | `src/lib/rooms/hub.ts` | 誰在房間裡、在做什麼，用 server-sent events 推送。每個人各自計時；「一起專注」給所有人同一個結束時間（每台裝置用自己的時鐘偏差換算），另有對個人說話、全房間時數的營火和房間動態。 |
| 讀書資料庫 | `src/lib/study/` | 讀 PDF、圖片和文件（視覺模型或用 tesseract 的本機 OCR），建立搜尋索引，產生筆記、測驗和錯題本。 |
| 夥伴 | `src/lib/agent/` | session、能看見與改動房間的工具、記憶、計畫、產生檔案（Word、簡報、試算表、PDF）、沙盒中的程式執行（WASM 版 QuickJS）。見 [COMPANION_zhtw.md](COMPANION_zhtw.md)。 |
| 行事曆 | `src/lib/calendar/` | Google 日曆與 CalDAV 雙向同步；憑證加密保存。見 [CALENDAR_zhtw.md](CALENDAR_zhtw.md)。 |
| 安全 | `next.config.ts`、`src/lib/net/`、`src/lib/rate-limit.ts` | CSP、拒絕跨站寫入、對外請求不能連到內網位址、依來源位址限流、上傳大小上限。 |

## 選擇與理由

| 選擇 | 而不是 | 理由 |
|---|---|---|
| 裝置優先的資料（Dexie＋同步） | 只放伺服器 | 房間要秒開、離線和沒登入都能用，而且讀書紀錄是學生自己的。伺服器那份是給第二台裝置用的。 |
| 單一 Next.js 程序，只要 Postgres | 獨立 API、Redis、佇列 | 自架只要一個容器。因為只有一個程序，房間和鎖放在記憶體裡；部署文件有寫明，要擴充的人會知道。 |
| 合成的環境音 | 錄好的音檔 | 不用追授權、下載量極小，每種聲音都能隨天氣和時間變化。 |
| Claude Agent SDK | 單次 chat completion 呼叫 | 夥伴要會規劃、用工具、讀檔案，頁面關掉後還能繼續做；agent 迴圈加上 hook 做得到，伺服器也能限制它。 |
| 相容 Anthropic 的閘道 | 綁定單一廠商的 API | 學校或學生可以接自己有的閘道，或帶自己的金鑰。 |
| YunUI（`@yuhuanowo/yunui`），從 npm 裝固定版本 | 在這個 repo 自己寫控制項 | 一套元件，有自己的測試和版本；元件在那邊修好，Nook 提高版本號就拿到。 |
| 計時器用時間戳記，不數 tick | 數計時器觸發次數 | 瀏覽器會節流、iOS 會暫停背景頁面；從時間戳記算出來的時間才不會錯。 |

## 測試

- **單元與整合測試**（vitest，`*.test.ts` 放在程式旁邊）：邏輯、store、路由防護，以及整個 repo 的規則，例如每個同步欄位都有宣告、每個 localStorage key 都有歸屬、每個 Markdown 連結都能開、每個相依套件的授權都審過。
- **端對端測試**（Playwright，`tests/e2e`）：在 Chromium 上以正式建置測試桌面和手機尺寸的房間。Pull request 跑 `@smoke` 核心流程；版本 tag（或手動觸發）跑全部。推到 `main` 靠 push 前的 hook（`pnpm check`）把關，映像建置成功就部署。
- **Safari**：Apple 特有的行為（沒有 Document PiP 時的子母畫面、沒有 canvas `filter`、專注鎖定）在改動時用 Playwright 的 WebKit 手動檢查；[APPLE_zhtw.md](APPLE_zhtw.md) 列出只有實機才看得到的部分。
