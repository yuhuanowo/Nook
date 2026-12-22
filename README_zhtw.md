# 窩 Nook

[English](README.md)

瀏覽器裡的沉浸式自習室。選一個會跟著時段和窗外天氣變化的場景，混一點雨聲和時鐘的滴答聲，開始專注計時，一個人讀或跟朋友一起讀。讀書夥伴是真正的 agent：會讀你的筆記、出測驗、幫你盯進度。

**正式網站：** https://study.yuhuanstudio.com · **授權：** [AGPL-3.0-or-later](LICENSE)

![房間：場景、時鐘和小工具](docs/images/room.png)

## 能做什麼

- **像一個真的地方的房間。** 像素、照片、影片和生成的場景，會隨時段和即時天氣變化；可以用自己的照片當場景；全螢幕時鐘有多種字面；小工具自由擺在格線上。
- **老實計算的專注時間。** 番茄鐘和正計時都以時間戳記計算，手機睡著也不會掉時間。每一段都算數，跨日會拆開。專注鎖定會進入全螢幕、藏起其他東西，要放棄得刻意按住才行。統計有每日目標、連續天數、熱力圖、24 小時分布、各科目標，以及一天的計畫與實際對照。

  ![專注頁：番茄鐘、這段要讀的科目、這一輪的安排和今天的進度](docs/images/focus.png)

- **聲音。** 二十種在瀏覽器即時合成的環境音和雜訊（沒有錄音檔）、生成音樂、電台、YouTube 和 Spotify，統一成一個「正在播放」，系統的媒體控制也看得到。
- **讀書工具。** 任務、考試和科目；讀書資料庫會讀 PDF 和掃描頁面，產生筆記、測驗和有間隔複習提醒的錯題本；單字卡會自動查字典。
- **真正的 agent 夥伴。** 以 Claude Agent SDK 打造：透過工具看見並改動房間、動手前先問、只記住你允許的事、在自己的資料夾裡工作、能做 Word、簡報、試算表和 PDF，關掉頁面後還會繼續做。可接任何相容 Anthropic 的閘道，或用你自己的金鑰。需要登入才能用（網站也可以開放給訪客，以來源位址限制用量）。
- **一起讀。** 房間裡每個人各自計時，也看得到彼此的狀態；任何人都能發起「一起專注」，所有人同一刻結束；可以對某個人說聲加油；全房間的讀書時數會讓營火越燒越旺，房間動態列出誰開始、誰讀完。朋友和群組有排行、出席紀錄和即時狀態。
- **資料是你的。** 房間沒登入、離線都能用；登入後跨裝置同步。Google 日曆和 CalDAV 雙向同步。所有資料可以一次匯出。介面有繁體中文和英文。
- **哪裡都能架。** 一個容器加上 Postgres。管理後台可以管使用者、房間、模型、場景包和網站設定。

## 執行

**自架**，用 Docker Compose（細節和第一個管理員帳號見 [docs/DEPLOY_zhtw.md](docs/DEPLOY_zhtw.md)）：

```sh
cp .env.example .env    # 設定 POSTGRES_PASSWORD 和 BETTER_AUTH_SECRET
docker compose up -d --build
```

**開發：**

```sh
pnpm install
cp .env.example .env.local   # 不填也能跑：沒有資料庫時帳號與同步關閉，其他功能照常
pnpm dev                     # http://localhost:3000
```

Spotify 登入要用 `http://127.0.0.1:3000` 開（Spotify 不接受 localhost）。

## 怎麼做的

Next.js 16 與 React 19、TypeScript、Tailwind 4 和 YunUI（我們自己的設計系統，從 npm 安裝），瀏覽器端用 zustand 和 Dexie，伺服器端用 Postgres 與 Drizzle、Better Auth、Claude Agent SDK，測試用 vitest 和 Playwright。

房間在裝置上執行、離線也能用；伺服器只放需要別人、需要密鑰、或需要大量運算的東西。每個部分為什麼這樣選、怎麼接在一起：[docs/ARCHITECTURE_zhtw.md](docs/ARCHITECTURE_zhtw.md)。

| 文件 | 內容 |
| --- | --- |
| [架構](docs/ARCHITECTURE_zhtw.md) | 由哪些部分組成，以及為什麼 |
| [開發指南](docs/DEVELOPING_zhtw.md) | 第一次改動前要知道的規則和坑 |
| [資料放在哪](docs/DATA_zhtw.md) | 裝置、伺服器、第三方，以及守住這些規則的測試 |
| [部署](docs/DEPLOY_zhtw.md) | Docker Compose 與 Dokploy |
| [讀書夥伴](docs/COMPANION_zhtw.md) | agent、它的工具和限制 |
| [行事曆同步](docs/CALENDAR_zhtw.md) | Google 日曆與 CalDAV |
| [管理後台](docs/ADMIN_zhtw.md) | 經營一個站 |
| [場景包](docs/scene-packs_zhtw.md) | 幫網站加場景 |
| [Apple 裝置](docs/APPLE_zhtw.md) | 網頁在 iPhone、iPad、Mac 上做得到和做不到的事 |

## 常用指令

| 指令 | 做什麼 |
| --- | --- |
| `pnpm dev` / `pnpm build` | 開發伺服器 / 正式建置 |
| `pnpm check` | lint、型別、格式、YunUI 檢查、單元測試（push 前的 hook 會跑） |
| `pnpm test` · `pnpm test:e2e` | 單元測試（vitest）· 瀏覽器測試（Playwright，要先啟動 app） |
| `pnpm licenses:check` · `pnpm licenses:report` | 檢查每個相依套件的授權都審過 · 把所有授權寫成一個檔案 |

## 參與

歡迎開 issue 和 pull request，請先讀 [CONTRIBUTING.md](CONTRIBUTING.md)。安全問題請看 [SECURITY.md](SECURITY.md)。所有參與者都要遵守[行為準則](CODE_OF_CONDUCT.md)。

## 授權

Nook 是自由軟體，採用 [GNU Affero General Public License](LICENSE) 第 3 版，或（由你選擇）任何更新的版本：如果你架設修改過的 Nook 給別人用，就必須提供他們原始碼。字型、資料和其他素材的出處列在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)；容器映像也附上了它包含的每個套件的授權（`THIRD_PARTY_LICENSES.txt`）。

讀書夥伴使用的 Claude Agent SDK 不是開源軟體，由 Anthropic 依其[商業條款](https://www.anthropic.com/legal/commercial-terms)提供。Nook 的其他部分不需要它也能運作。
