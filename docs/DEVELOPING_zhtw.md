# 開發指南

[English](DEVELOPING.md)

給要改 Nook 的人：技術棧、資料怎麼流、踩過的坑。產品企劃在 `../../PLAN.md`。

## 技術棧

Next.js 16（App Router、Turbopack、`cacheComponents: true`）· React 19 · TypeScript · Tailwind 4 · **YunUI**（`vendor/yunui`，內嵌的原始碼）· zustand · Dexie（瀏覽器端資料庫）· Drizzle ＋ Postgres · Better Auth · zod · Tone.js（生成音樂）· dnd-kit（小工具拖曳）· tsdav（CalDAV）· Claude Agent SDK（讀書夥伴）· vitest · Playwright。

**Next 16 跟你熟悉的 Next 不一樣。** 寫 Next 相關的程式前，先看 `node_modules/next/dist/docs/` 裡對應的說明（快取、`use cache`、route handler、`proxy.ts` 取代 middleware）。

## 規則

- **UI 只用 YunUI。** 不寫原生 `<button>`、`<input>`；缺什麼就加進 `vendor/yunui`（見 README 的「UI 與 YunUI」）。`pnpm yunui:audit` 會檢查。
- **文案是繁體中文**，直接寫在元件裡；說人話、說清楚按了會怎樣。
- 純邏輯旁邊放 vitest 測試（`*.test.ts`）；畫面行為寫 Playwright（`tests/e2e`）。
- 用到 hook 或瀏覽器 API 的模組才加 `"use client"`；引擎要能在伺服器端被 import（模組最外層不碰 `window`）。
- repo 裡的文件寫英文；中文版另存 `<名稱>_zhtw.md`。
- 程式碼格式：prettier，寬度 200（`npx prettier --print-width 200 --write <檔案>`）。
- 交出去之前：`pnpm typecheck && pnpm lint && pnpm yunui:audit && pnpm test`，有動到畫面再跑 Playwright。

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
