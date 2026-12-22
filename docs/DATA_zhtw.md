# 資料放在哪裡

哪些留在裝置上、哪些送到伺服器、哪些會交給第三方。程式碼照這些規則走；標了 **（有測試）** 的由測試把關。[English](DATA.md)

## 規則

1. **個人的讀書資料以裝置為主。** 科目、任務、考試、專注紀錄、音景組合、自訂場景和房間設定，工作中的那份在裝置上（IndexedDB 和 localStorage），沒登入、沒網路也都能用。登入後帳號就是它們的主人：伺服器留一份讓別的裝置拿得到，登出時清空這台裝置（`src/lib/db/owner.ts`）。
2. **伺服器只放需要它的東西：**
   - 要跟別人有關的：好友、群組、一起讀的房間；
   - 要保管祕密的：你自己的模型金鑰、Google 行事曆的授權、CalDAV 密碼（在資料庫裡加密）；
   - 要算很重或用模型的：資料夾（讀檔、OCR、搜尋）、讀書夥伴、語音轉文字；
   - 整個網站的：設定、場景包、管理員稽核紀錄。
3. **瀏覽器只跟 Nook 的伺服器講話，不直接連第三方**，除非重點就是你在那邊的帳號：Spotify（播放和它的登入），以及你自己選的 YouTube／Spotify／SoundCloud 播放器。其他的（天氣、地名、搜尋城市、字典、網路搜尋）都經過伺服器，第三方看到的是伺服器，不是你。Content-Security-Policy（`next.config.ts`）只放行這幾個網域。**（有測試：`tests/e2e/scene.spec.ts` 的城市搜尋；CSP）**
4. **屬於你的跟著你走。** 每張有 `user_id` 的資料表都連到使用者，刪帳號時一起刪掉 **（有測試：`src/lib/db/schema-ownership.test.ts`）**，而且不是在帳號匯出裡，就是寫明了不匯出的理由 **（有測試：`src/lib/account/export-spec.test.ts`）**。祕密一律不匯出。

## 每種資料在哪

| 資料 | 裝置上 | 伺服器上 | 以誰為準 | 同步 |
|---|---|---|---|---|
| 科目、任務、考試、專注紀錄、音景組合 | IndexedDB `nook` | `subjects`、`tasks`、`exams`、`focus_sessions`、`presets` | 裝置；登入後是帳號 | `/api/sync`，一列一列（`server_seq`），離線時排隊（`outbox`） |
| 房間、小工具、鬧鐘、計時設定、音樂選擇、場景 | localStorage（`nook-room`、`nook-widgets`…） | `user_state` | 最後改的那次 | `/api/state`；每台裝置自己的欄位留在本機（`src/lib/db/state-sync.ts`） |
| 自訂場景（圖片、影片） | IndexedDB `nook-scenes` | `user_scenes`、`user_scene_blobs` | 裝置；登入後是帳號 | `/api/scenes` |
| 資料夾（檔案、筆記、測驗、錯題、來源、提醒） | — | `study_*`、`quiz_attempts` | 伺服器 | 需要帳號（讀檔和搜尋在伺服器上跑） |
| 讀書夥伴的對話、記憶、計畫 | localStorage 留最近的對話 | `companion_*`、`agent_memory` | 伺服器（沒登入時只在這台裝置） | — |
| 自己的模型金鑰、額度 | — | `user_ai_settings`（加密） | 伺服器 | — |
| 行事曆 | — | `calendar_links`（密碼加密）、`calendar_items` | 行事曆本身 | 雙向，`/api/calendar/sync` |
| 好友、群組 | 有快取 | `profiles`、`friendships`、`groups`、`group_members` | 伺服器 | — |
| 一起讀的房間 | — | 伺服器記憶體（`src/lib/rooms/hub.ts`） | 伺服器，房間開著的時候 | server-sent events |
| Spotify 登入 | localStorage（token 不離開裝置） | — | Spotify | — |
| 天氣、地名 | 留最後一次的結果 | — | 氣象署／Open-Meteo／OpenStreetMap，由伺服器去問 | — |

## 會交給第三方的

| 誰 | 從哪送 | 拿到什麼 | 為什麼 |
|---|---|---|---|
| 模型閘道（`ANTHROPIC_BASE_URL`，或你自己的） | 伺服器 | 讀書夥伴、OCR、搜尋、語音轉文字要處理的內容 | 讀書夥伴和資料夾 |
| Spotify | 瀏覽器 | 你的 Spotify 登入和播放的內容 | 你的 Spotify 帳號 |
| YouTube、SoundCloud、Apple Music、網易雲 | 瀏覽器（它們的播放器） | 你播了它們的連結 | 你選的播放器 |
| Google 行事曆、CalDAV 伺服器 | 伺服器 | 你同步的考試和計畫 | 你的行事曆 |
| 氣象署、Open-Meteo | 伺服器 | 約 1 公里精度的位置（預報約 10 公里）、輸入的城市名 | 天氣 |
| OpenStreetMap Nominatim | 伺服器 | 約 1 公里精度的位置 | 地名 |
| Free Dictionary、萌典 | 伺服器 | 查的字 | 單字卡 |
| Tavily、Brave、維基百科 | 伺服器 | 讀書夥伴的搜尋關鍵字 | 網路搜尋 |
| Resend 或你的 SMTP 伺服器 | 伺服器 | 信箱和登入連結 | 帳號信件 |

## 跑不只一台伺服器時

一起讀的房間（`src/lib/rooms/hub.ts`）、流量限制（`src/lib/rate-limit.ts`）和模型清單快取都放在單一伺服器程序的記憶體裡。Nook 設計成只跑一台；在負載平衡後面跑兩台，房間和限制會被拆成兩半。
