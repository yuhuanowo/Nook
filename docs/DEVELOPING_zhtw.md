# 開發指南

[English](DEVELOPING.md)

給要改 Nook 的人：技術棧、資料怎麼流、踩過的坑。整體架構見 [ARCHITECTURE_zhtw.md](ARCHITECTURE_zhtw.md)。

## 技術棧

Next.js 16（App Router、Turbopack、`cacheComponents: true`）· React 19 · TypeScript · Tailwind 4 · **YunUI**（`@yuhuanowo/yunui`）· zustand · Dexie（瀏覽器端資料庫）· Drizzle ＋ Postgres · Better Auth · zod · Tone.js（生成音樂）· dnd-kit（小工具拖曳）· tsdav（CalDAV）· Claude Agent SDK（讀書夥伴）· vitest · Playwright。

**Next 16 跟你熟悉的 Next 不一樣。** 寫 Next 相關的程式前，先看 `node_modules/next/dist/docs/` 裡對應的說明（快取、`use cache`、route handler、`proxy.ts` 取代 middleware）。

## 規則

- **UI 只用 YunUI。** 不寫原生 `<button>`、`<input>`；缺什麼就加進 YunUI（見下方「UI 與 YunUI」）。`pnpm yunui:audit` 會檢查。
- **文案放在 `messages/zh-TW.json` 和 `messages/en.json`**（next-intl），以繁體中文為主；說人話、說清楚按了會怎樣。程式碼裡留下的中文要加 `// i18n: keep` 說明原因。
- 純邏輯旁邊放 vitest 測試（`*.test.ts`）；畫面行為寫 Playwright（`tests/e2e`）。spec 的 `test` 和 `expect` 要從
  `tests/e2e/fixtures.ts` 引入，不要直接從 `@playwright/test`：它會在測試結束時關掉測試自己開的瀏覽器 context，否則那些 context 會一直開著房間，拖慢後面所有測試（有單元測試檢查 import）。
- 用到 hook 或瀏覽器 API 的模組才加 `"use client"`；引擎要能在伺服器端被 import（模組最外層不碰 `window`）。
- repo 裡的文件寫英文；中文版另存 `<名稱>_zhtw.md`。
- 程式碼格式：prettier（`.prettierrc.json`，寬度 200）；`pnpm format` 或 `pnpm exec prettier --write <檔案>`。
- 從面板打開的選單和清單會畫在 `<body>` 最後面。會「點外面就關」的面板，要先問 `inFloatingLayer`（`src/lib/floating-layer.ts`）。標了 `@webkit` 的測試也會用 Safari 的引擎跑（`--project=webkit`；第一次先 `pnpm exec playwright install webkit`）：跟焦點、捲動、選單有關的都要標。
- 交出去之前：`pnpm check`（lint、型別、格式、YunUI 檢查、單元測試；push 前的 hook 也會跑），有動到畫面再跑 Playwright。
- 新增的相依套件必須是 `scripts/licenses.mjs` 允許的授權；不是的話 `pnpm licenses:check`（CI 會跑）會失敗。

## UI 與 YunUI

介面一律用 YunUI 的元件組成（npm 上的 `@yuhuanowo/yunui`，`package.json` 寫死版本），不自己寫原生按鈕、輸入框（`pnpm yunui:audit` 會擋）。缺元件或要改元件，到 [YunUI 的 repo](https://github.com/YuhuanStudio/YunUI) 改：

1. 在那邊改，跑它的測試（`pnpm test`）。
2. 發布前想先在 Nook 試：在 YunUI 跑 `pnpm build && pnpm pack`，再到這裡 `pnpm add <那個 .tgz>`。這個改動不要 commit。
3. 新版上了 npm 之後，在這裡提高版本（`pnpm add -E @yuhuanowo/yunui@<版本>`），把 `package.json` 和 lockfile 一起 commit。

模型與供應商圖示由本站的 `public/yunui-icons` 提供（`src/app/Providers.tsx` 的 `YunUIProvider` 設定 `iconBasePath`），不靠 CDN；提高版本後跑 `pnpm yunui:icons` 複製過來（有單元測試檢查兩邊一致）。

## 踩過的坑（一定要看）

- **讀環境變數的 GET 路由要 `await connection()`**（`next/server`）。開了 `cacheComponents`，沒碰到 request 的 GET 會在**建置時**就算好答案，伺服器之後的設定完全讀不到（「登入未開放」「夥伴沒啟用」都是這樣來的）。`src/app/api/routes.test.ts` 會擋。
- **`process.env.NEXT_PUBLIC_*` 在建置時就被寫死**，連伺服器端、連拼接出來的名字都會。要在執行時讀（Dokploy 設的值），用 `/api/site-config` 那種從 `Object.entries(process.env)` 找的寫法。
- **不要讓 `.nook-ui` 只靠 `pointer-events: none` 隱藏**：子元素常有 `pointer-events-auto`，要用 `visibility: hidden`。反過來，要在閒置時留下的東西（播放卡片）要記得 `visibility: visible`。
- **祖先元素加 `filter`、`mask`、`opacity` 動畫的 `fill: both`，會讓裡面的毛玻璃（backdrop-filter）失效。** 遮罩請加在卡片自己身上。
- 資料表變更：改 `src/lib/db/schema.ts`，`pnpm exec drizzle-kit generate` 產生遷移；伺服器啟動時會自動套用（`src/instrumentation.ts`）。

## 資料怎麼流

- **本機優先**：任務、考試、專注紀錄存在 Dexie（`src/lib/db/local.ts`），登入後由 `/api/sync` 跟伺服器雙向同步。沒有資料庫也能完整使用。
- **場景與聲音的共用狀態**：`useBridge`（`src/engines/bridge/store.ts`）——場景、天氣、地點、各環境音音量、窗戶開關。引擎訂閱它，UI 只寫入意圖。
- **番茄鐘**：`useTimer`（`src/features/timer/store.ts`），以 `endsAt` 為準；完成事件 `timerEvents.onComplete`，統計訂閱它。
- **現在播放**：`src/features/music/nowPlaying.ts` 統一 Nook 自己的音樂、YouTube、Spotify（本機或其他裝置），小工具、播放卡片和系統的 Now Playing 都用它。
- **小工具**：`src/features/widgets/`。`widgets.tsx` 是清單；內容在 `w-time.tsx`、`w-study.tsx`、`w-room.tsx`；共用的設計元件（進度環、長條、空狀態…）在 `kit.tsx`；擺放與拖曳在 `WidgetLayer.tsx`、`grid.ts`。新增一個小工具：在 `store.ts` 的 `WidgetId` 加 id，寫 Body，再加進 `WIDGETS`。

## 視覺語言

場景就是頁面，介面是浮在上面的毛玻璃（YunUI 的 Toolbar、Card）。主色跟著「外觀 → 主色」（`--nook-accent`）。動畫柔和、200–500 ms，尊重 `prefers-reduced-motion`。小工具照 iOS：一行小標、一個大的重點、一點補充；空狀態要有圖形和一句引導。
