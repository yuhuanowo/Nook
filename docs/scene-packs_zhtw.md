# 場景包

[English](scene-packs.md)

場景包讓單一網站加入高品質的動態像素場景，圖不必放進 repository 或 Docker 映像。管理員在 `/admin` → 內容與儲存 → 網站場景匯入一個 `.zip`。Nook 不需要場景包也能完整執行：沒有場景包時，房間有五個內建場景和生成的背景。

場景沿用包內的 id（例如 "night-highway"），所以選過它的人在匯入後會自動拿回；匯入前他們看到預設場景，原本的選擇不會被改掉。

## 場景包的內容

```
pack.zip
├── pack.json
└── night-highway/
    ├── sheet.png        所有影格排成格子（欄數 × 列數，每格 width × height）
    └── thumb.png        選單用的 16:9 靜態圖（九個場景是 640×360）
```

`pack.json` 的範例見[英文版](scene-packs.md)。一個場景就是引擎自己的場景定義（`src/engines/scene/sprite/types.ts`）寫成資料：

| 欄位 | 意思 |
|---|---|
| `id` | 小寫英數與 `-`，2–40 字元，不能是內建場景的 id |
| `names`、熱點 `label` | **同時**有 `zh-TW` 與 `en` 兩種文字 |
| `width`、`height` | 一格的像素（16–1024） |
| `frameMs`、`frameCount`、`columns` | 每格時間、影格數、sheet 每列幾格（預設一列） |
| `loop`、`thunder` | 待機循環與閃電的影格範圍（含頭尾） |
| `depicts` | `night`、`day`、`dusk` 或 `any`；其他時段會輕輕調色 |
| `season` | 可選：`spring`、`summer`、`autumn`、`winter`；場景選單依此分組 |
| `layers` | 1–24 層：`id`、`src`、`kind`（`static`／`loop`／`thunder`），可選 `blend`、`depth`、`rain`（1–3）、`light` |
| `hotspots` | 最多 12 個：`lamp`、`window`、`tasks`、`timer`，或帶 Nook 有的 `sound` 的 `sound` |
| `presence`、`glows` | 其他人出現的位置；暖色光暈 |
| `light`、`ink`、`dim` | 房間的光色；淺色畫面用的深色字；0–0.6 的暗度 |
| `thumb`、`focus`、`focusPortrait` | 選單縮圖；視覺重心（手機另有一組） |
| `credit` | `author`、`url`（https，只當連結顯示，不會被讀取），可選的 `title` 與兩種語言的 `licence` |
| `sheltered` | 這張畫上面不畫雨 |

sheet 的大小是 `width × columns` 乘 `height × rows`；`static` 圖層可以只有一格。匯入時會檢查每張圖的實際尺寸。

## 會被拒絕的

格式很嚴格：多出來的欄位、只有一種語言的文字、超出畫面的座標、重複的場景 id 都是錯誤。沒有程式碼、沒有遠端圖片網址、不收 SVG。

- 圖片只收 **PNG 或 WebP** 靜態圖，類型看檔案內容，不看副檔名。
- 檔名必須待在包內：不可有 `..`、絕對路徑、反斜線；清單沒用到的檔案也是錯誤。
- 上限（以目前最大的九個 1041uuu 場景為準：一張 sheet 最大 4000×2560 px、670 KB，九個共 2.2 MB）：

| | 上限 |
|---|---|
| zip | 64 MB |
| 檔案數 | 400 |
| 單一檔案（解壓後） | 8 MB |
| 全部檔案（解壓後） | 64 MB |
| 一張圖 | 每邊 16384 px、4000 萬像素 |
| 超過 64 KB 的檔案 | 解壓後不得膨脹超過 50 倍 |
| 每包／整個網站的場景數 | 40／80 |

大小取自 zip 的目錄，並在解壓時強制執行，所以謊報大小的 zip 會被擋下，而不是被解開。

## 工具

```
node scripts/scene-pack.mjs build <資料夾> <out.zip>   # 檢查資料夾再打包（同樣內容永遠打出同樣的 zip）
node scripts/scene-pack.mjs check <pack.zip>           # 跑匯入時的檢查，並列出摘要
```

兩個都需要 Node 22.18 以上。它們跑的是伺服器自己的檢查，`check` 通過的包就能匯入。

## 在網站上

- `/admin` → 內容與儲存 → 網站場景：匯入（場景 id 已存在就更新）、顯示或隱藏、上移下移、刪除。每個動作都會記在稽核紀錄。
- 所有人從 `GET /api/site-scenes` 取得清單（有快取與 ETag）；房間先用這台裝置上次看到的清單，再換成新的。
- 圖片在 `/api/site-scenes/file/<檔案內容的 SHA-256>`：公開、永不改變，回應的類型取自檔案內容並加上 `nosniff`。Service worker 會保存它們，離線也看得到。
- Migration `0017_site_scenes` 建立 `site_scenes` 與 `site_scene_files`。
