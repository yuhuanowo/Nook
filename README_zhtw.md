# 窩 Nook

[English](README.md)

沉浸式線上自習室：像素場景、番茄鐘、環境音與音樂、任務與考試倒數、可以自由擺放的小工具、一起讀的房間、行事曆同步、AI 讀書夥伴。

正式網站：https://study.yuhuanstudio.com

## 開始

```sh
pnpm install          # 會順便建置內嵌的 YunUI（vendor/yunui）
cp .env.example .env.local   # 不填也能跑：沒有資料庫時帳號與同步關閉，其他功能照常
pnpm dev              # http://localhost:3000
```

Spotify 登入要用 `http://127.0.0.1:3000` 開（Spotify 不接受 localhost）。

## 常用指令

| 指令 | 做什麼 |
| --- | --- |
| `pnpm dev` / `pnpm build` | 開發 / 正式建置 |
| `pnpm typecheck` · `pnpm lint` | 型別檢查（含 Next 產生的路由型別）· ESLint |
| `pnpm test` | 單元測試（vitest） |
| `pnpm exec playwright test` | 端對端測試（需要先 `pnpm dev`） |
| `pnpm yunui:audit` | 檢查 UI 有沒有照 YunUI 的規範（嚴格模式，CI 也會跑） |
| `pnpm yunui:watch` | 改 `vendor/yunui` 時開著，存檔自動重建 |
| `pnpm yunui:status` / `pull` / `push` | 內嵌 YunUI 與 YunUI 本體的同步（見下） |

## 資料夾

```
src/app/            Next.js 路由與 API（/api/*）
src/features/       各功能：room（主畫面、面板、設定）、widgets（小工具）、timer、tasks、music、account…
src/engines/        場景（像素動畫）、音訊、音樂、天氣與場景的共用狀態（bridge）
src/lib/            資料庫（本機 Dexie ＋ 伺服器 Postgres/Drizzle）、登入（Better Auth）、行事曆同步、天氣
vendor/yunui/       內嵌的 YunUI 元件庫（原始碼，可以直接改）
drizzle/            資料庫遷移（伺服器啟動時自動套用）
tests/e2e/          Playwright 測試
docs/               開發指南、部署、行事曆、TODO、研究筆記
```

English: [README.md](README.md)

更多：[開發指南](docs/DEVELOPING_zhtw.md) · [部署](docs/DEPLOY.md)（英文） · [行事曆同步](docs/CALENDAR_zhtw.md) · [TODO](docs/TODO_zhtw.md)

## UI 與 YunUI

介面一律用 YunUI 的元件組成，不自己寫原生按鈕、輸入框（`pnpm yunui:audit` 會擋）。缺什麼元件或樣式要改，就直接改 `vendor/yunui/src`：

1. `pnpm yunui:watch` 開著，改完存檔，Nook 馬上用到新的版本。
2. 在 `vendor/yunui` 跑它自己的測試：`pnpm --filter @yuhuanowo/yunui test`。
3. 改好之後 `pnpm yunui:push` 把改過的檔案送回 YunUI 本體（需要本機有 YunUI repo，路徑用 `YUNUI_DIR` 指定），在那邊檢查符合 YunUI 的設計規範後再 commit。
4. YunUI 本體有新版本時：`pnpm yunui:pull`。兩邊改了同一個檔案會停下來，讓你手動合併，不會蓋掉。

模型與供應商圖示由本站的 `public/yunui-icons` 提供（`src/app/Providers.tsx` 的 `YunUIProvider` 設定 `iconBasePath`），不靠 CDN；YunUI 新增圖示後跑 `pnpm yunui:icons` 複製過來。

`vendor/yunui/.upstream.json` 記著這份副本對應 YunUI 的哪個版本，以及上次同步時每個檔案的指紋。

## 部署

推到 `main` 後 GitHub Actions 會跑型別檢查與測試、建 Docker image 推到 GHCR，再通知 Dokploy 重新部署。設定方式見 [docs/DEPLOY.md](docs/DEPLOY.md)。
