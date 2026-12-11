# Nook 場景 / 視覺研究（visual study）

> 文中的截圖與素材圖檔太大，不放在 repo：保存在 `Study/reference/nook-research/docs/research/`（同樣的相對路徑）。

日期：2026-12-02　範圍：只做研究與建議，不使用任何他人美術。
截圖位置：`/Users/yuhuan/Documents/YZU/Study/nook/docs/research/shots/scene-*.png`（以下簡稱 `shots/`）。
參考程式碼根目錄：`/Users/yuhuan/Documents/YZU/Study/reference/`（以下簡稱 `ref/`）。

---

## 0. 先講結論（TL;DR）

1. 上一版「程序生成的平面矩形城市 + 窗框」之所以醜，不是 code 的問題，而是**沒有任何人為的取捨**：沒有被設計過的剪影、沒有統一調色盤、沒有「光」的敘事。我們研究的六個 repo 裡，**真正好看的只有 moli-room（3D + 後處理 + 日夜調色）和 orion（專業插畫影片）**；其餘（cityscape、magenta）只在「架構」和「小技巧」上有參考價值。
2. 1041uuu 的魅力來自**幾乎靜止的畫面 + 散佈全畫面的許多微小動作 + 刻意簡化的色彩與形狀 + 以不同週期（3 的倍數／4 的倍數）掩蓋 loop 接縫**，不是靠技術炫技。這些全是「手藝」，程式無法生成。
3. 建議路線：**(b) 作者繪製的像素底圖（索引色 / 材質分區）+ 程式驅動的動態元素 + shader 調色盤 ramp 做時間與天氣**。底圖必須有「人」來畫（自己畫、委託像素畫師，或 AI 只當草稿再手工重畫）。純 (a)「AI 插畫 + relight」天花板最高，但最容易再被說「AI 味」，且版權與一致性風險最大，只建議當輔助。
4. 第一個場景建議：**〈雨夜窗邊書桌 / 小鎮鐵道口〉**，480×270 邏輯解析度、整數倍放大，5 層 + 十餘個獨立動畫元素，詳見第 5 節。
5. 能合法重用的只有：MIT / Apache-2.0 / BSD 的**程式碼**（附授權聲明）。所有圖像（包含 raindrop-fx demo 的 pixiv 背景、orion 的影片、moli-room 全部、1041uuu 作品）都**只能學習，不能使用**。

---

## Part A：程式碼與 live demo 研究

### A1. magenta_lofi-player（Apache-2.0）— 「像素房間」其實是疊 `<img>`

**房間怎麼組成**
- 底圖是一張 885×435 的像素房間圖 `assets/rooom-0.png`（`ref/magenta_lofi-player/index.html:87`），用 `<img id="background-image">` 鋪滿；容器高度寫死比例 `backgroundImage.clientWidth * (435/885)`（`script.js:407`）。全部物件以「百分比」定位，所以任何寬度都等比縮放。
- 每個家具是獨立的 PNG/GIF：`addImageToCanvasDiv(src, {width:'%', left:'%', top:'%', zIndex})`（定義在 `script.js:1139-1190`；建立呼叫在 `script.js:459-870`）。本質就是**絕對定位的 DOM 圖層堆疊**，z-index 決定前後。
- 窗外風景：4 個 GIF（`rain-0.gif` 494×494、`waves.gif` 398×240、`city.gif` 460×306、`city-sunset.gif` 636×450，檔案 37KB~1MB）放在 `zIndex:-2`，而窗框 `window-0.png`（325×180，玻璃處透明）放在 `zIndex:0`（`script.js:482-515`）。**「窗框 PNG 挖洞 + 後面墊動畫」**是最便宜的窗景做法，缺點是窗外永遠是固定 GIF。
- 切換「背景」= 顯示一個 GIF、隱藏其他（`script.js:1106-1114`），同時切換對應的環境音（rain / waves / street / kids，`script.js:130`）。**沒有時間或天氣同步，也沒有日夜變體**——只有一個手動輪替。
- 點擊物件→行為：不是 hit-test，而是每個 `<img>` 掛 `addEventListener('click')`（例如窗戶 `script.js:1024`、收音機 `script.js:700`、電視 `script.js:704`、燈 `script.js:907-913` 直接換 `lamp-on.png`/`lamp-off.png`）。另有「文字指令→CLICK_CAT / CLICK_WINDOW」的 callbacks 表（`script.js:65-67`, `2695-2705`, `2775-2795`）。拖曳元素用 mousedown/move 實作，並以 8 frame 閾值區分拖曳與點擊（`script.js:114`, `2335-2350`）。
- 貓、狗是 GIF（`cat-75.gif` 390×510），開燈 `light-on/off.png` 的切換同時啟停 Tone.js transport（`script.js:1460-1482`）。
- 整個 `assets/` 9.5MB；PNG 是低解析度像素圖，靠瀏覽器放大（螢幕截圖證實）。

**螢幕截圖 `shots/scene-magenta-room.png`**：洋紅色頁面中央一個藍框，裡面是暗色像素房間（loading 87% 的遮罩下仍可見）：窗外下著雨（深色玻璃上細白斜線）、左邊書桌紅椅、站立的人物、中間小電視、右邊深藍沙發與鍵盤、吊燈、吉他。整體很暗，**沒有光池、沒有光暈**，只是「像素圖貼在一起」。

**學到的**：窗框透明挖洞 + 後層動畫、百分比定位保持比例、物件即 DOM 的點擊處理。
**沒學到 / 不足**：沒有任何光線系統，所以看起來只是「圖」，不是「場景」。這正是我們要用 shader 補的部分。

---

### A2. norsizu_moli-room（CC BY-NC 4.0 — 僅學習，不可商用、不可複製）

這是 three.js r128 的 3D 小房間（`README.en.md:26`），**真實時間 + 真實天氣同步**做得最完整。

**時間 / 地點 / 天氣同步**（`ref/norsizu_moli-room/realworld.js`）
- 太陽位置：SunCalc 的數學移植，`sunPos()` 回傳高度角與方位角（`realworld.js:15-23`），`sunTimes()` 算日出日落（`:25-33`）。這就是 `ref/mourner_suncalc`（BSD-2）的同一套公式，我們可以直接用 SunCalc。
- 定位優先序：URL `?lat&lon` → localStorage 的精準定位 → IP 查詢（若 IP 時區與本機時區不符視為代理而拒絕）→ 本機時區對應城市（`realworld.js:36-77`）。
- 天氣：Open-Meteo（免 key）`current=weather_code,cloud_cover,wind,precipitation,snow_depth,is_day`（`:111-125`），WMO code → `{cloud, rain, snow, thunder, fog}` 0..1 連續值（`wmo()`，`:98-110`）。實測雲量取 `max(code推測*0.5, 實測)`。
- Debug 參數：`?at=21:30&wx=rain&lat=&lon=`（`README.en.md:47`），我們也應該做同樣的開關，方便截圖與測試。

**光線與日夜**（`ref/norsizu_moli-room/index.html`）
- 三段式調色盤：每個顏色都是 `[正午, 黃金時刻, 夜晚]` 三個值，用 `gold`、`n` 兩個 0..1 變量連續 lerp（`index.html:3512-3517` 的 `P`；`mixC` 在 `:3519`）。例：天空頂 `0x5b92e4 / 0x9aa6d6 / 0x121838`，地平線 `0xc4dcf2 / 0xf6cdb2 / 0x2f3a6c`，太陽色 `0xfff3e2 / 0xffc27e / 0x98acff`。**這個「三關鍵幀 ramp」的結構我們可以直接採用。**
- 日夜切換不是瞬間：`tod` 以每秒 0.8 的上限追向目標（`:3544-3546`），黃昏判定以太陽高度 +1°→−9° 的 civil twilight 做平滑（`:3541`）。
- 檯燈：夜晚自動開（`:3614-3615`），`lampK` 以 2.5/s 淡入，點光源強度、燈罩 emissive、燈泡顏色倍增 4 倍（`:3643-3645`）。
- 太陽光束穿過窗戶 + 飄浮塵（`:1953-1990`）。
- 雨：1800 條線段、依 `W.rain` 決定繪製數量（`:2106-2140`）；雪 3200 個點（`:2116-2149`）；地面「濕度」`W.wetness` 下雨後 30 分鐘才退（`:3594`）；雪蓋度隨降雪累積、溫度 >0.5°C 融化（`:3572-3580`）；雷閃光 `W.flash` 以包絡 [0,1]→[0.09,0.15]→[0.16,0.8]→[0.3,0] 做出「亮-暗-亮」（`:2160-2168`）。
- **後處理（讓畫面「溫暖又好看」的關鍵）**（`:2171-2227`）：HalfFloat RT + 4x MSAA → **UnrealBloom**（強度 0.26~0.55，閾值 0.97→0.92，**正午只用極低 bloom，黃金時刻與夜晚才放大**，註解 `:3647` 明說「正午 bloom 會讓亮天空像霧一樣蓋住一切」）→ **tilt-shift 景深**（上下模糊帶，28 tap）→ **grade pass**：ACES filmic、gamma、陰影染藍紫 `(0.028,0.018,0.05)`、高光染暖 `(1.04,1.0,.94)`、輕微去飽和 6%、**暗角**、**逐幀膠片顆粒** ±0.02。
- 曝光隨夜晚上升（1.0→1.35）、燈亮再 +0.08、閃電 +0.3（`:3648`）。

**螢幕截圖（我實際看到的）**
- `shots/scene-moli-day-clear.png`（`?at=14:00&wx=clear`）：淡藍牆面的等角小房，暖木地板、藍白格毯、紅電視、青綠冰箱，窗外柔和草地與霧化遠景；整體偏粉彩、陰影柔、有輕微景深模糊，天空是奶油白。
- `shots/scene-moli-dusk.png`（`at=19:00`）：已經是夜藍色環境，左側檯燈亮起，地板被燈光染成橘粉，窗外是深藍湖面；牆面冷藍與地板暖橘形成明顯**冷暖對比**——這就是「好看」的來源。（註：此時 HUD 的日落 15:29 與我設的 19:00 一致地判定為夜，因為示範位置/本機時區換算，細節不影響結論。）
- `shots/scene-moli-night-rain.png`（`at=22:30&wx=rain`）：雨絲是畫面前景的半透明白線，背景整體變深綠藍，檯燈與串燈在牆上形成光暈，電視螢幕發光；貓睡在床上。氣氛溫暖、對比低、顏色數少。
- `shots/scene-moli-snow.png`（`at=10:00&wx=snow`）：整個環境被雪白覆蓋，雪點大小不一（有前景大顆模糊雪），環境變成一片粉白霧，檯燈沒亮。

**學到的（技術，不涉及資產）**：①三關鍵幀調色盤 ②光源「淡入」而不是開關 ③bloom 隨日夜調整強度 ④陰影染色不用黑 ⑤顆粒 + 暗角 + 輕微去飽和 ⑥天氣參數連續值並做平滑 ⑦濕度/積雪有「記憶」。
**不可用**：全部模型、貼圖、配色數值若逐字複製即屬改作（CC BY-NC 禁商用）。上面引用的色票只作說明，我們會自己定義。

---

### A3. marianmeres_cityscape（MIT）— 架構漂亮，視覺只有「剪影 + 光點」

**引擎 / renderer 縫（seam）**（`ref/marianmeres_cityscape/AGENTS.md:1-45`）
- 模擬核心完全無 DOM、決定性（seeded RNG），實體只輸出 `DrawCommand`（7 種基本圖元）到 `DisplayList`，由 `Renderer` 介面消費（`src/engine/render/draw-command.ts`, `renderer.ts`）。有三種 renderer：Canvas、ASCII、**PixelArt**（`src/render/pixelart/pixelart-renderer.ts`）。這個 seam 讓同一份場景可以換畫法，對 Nook 的啟示：**場景資料（時間、天氣、光源）與繪製分離**，日後可換 WebGL。
- **PixelArt renderer 的三步驟**（`pixelart-renderer.ts:1-20`）：①低解析度離屏繪製（1 個藝術像素 = `pixelScale` CSS px）②用 **median-cut** 從「當前畫面」抽出調色盤（預設 32 色，`engine/render/pixel/palette.ts:1-40`），建 Oklab 最近兩色 LUT，用 **Bayer 8x8 有序抖色**量化（`pixelart-renderer.ts:101` `makeBayer(3)`）③最近鄰放大。調色盤每數幀才重抽一次以免閃爍，但註解承認「快速變色時調色盤會跳階」。→ **可借用概念：把程序漸層用 Bayer 抖色量化成像素風**，但我們會用固定 master palette（而不是即時 median-cut）以避免跳階。

**夜城的調色盤與深度**
- `Palette = {warm, cool}` 兩端，每端 9 個顏色（`src/cityscape/palette.ts:20-67`）。預設 navy：天空 `#0a1030 / #141d44 / #26305f`，地平線光污染 `#3a4a86`，**遠樓 `#2b376b`（較亮、偏藍）→ 近樓 `#0a1026`（最暗）**，窗光 `#ffd9a0`（暖）/ `#bfe0ff`（冷）。一個 `warmth` 單一相位 clock 在 warm/cool 間內插，所有顏色同步變化（`src/cityscape/mood.ts:1-12`）。→ 這就是**大氣透視**：越遠越亮、越偏天空色。
- 視差：`parallaxLayers` 條樓帶，depth 0.6→0.92、scale 0.78→1.05，遠帶稍高（`src/cityscape/generation/skyline.ts:59-69`）；最近一帶排除摩天樓（`:75`）。前方還有地面霧層 depth 1.05（`src/cityscape/sky/fog.ts`），霧色取 haze 與 horizonGlow 混合——「地平線的霧」是深度感的主要來源。
- **亮窗**：每棟樓一格 `lit` 陣列，**單一倒數計時每次只翻一格**（既動畫又讓比例漸近目標，`src/cityscape/buildings/window-grid.ts:4-7, 96-102`）；每扇窗有固定的冷暖偏移與亮度 0.6~1.0（`:149-160`）；頂樓偏暖；有 22% 窗戶半遮百葉；有「加班樓層」整層亮；一個霓虹招牌（`:139-168`）；近層才畫光暈 `glow`（`:130`, `:170-176`）。→ **「窗戶不是均勻的」**是它比 naive skyline 好看的主因。

**螢幕截圖**
- `shots/scene-cityscape-night-city.png`（點 Enter the city 後）：深海軍藍夜空、細小星點、一排高低錯落的暗藍剪影，窗光為暖黃/少數冷白，幾支紅色航空燈、青綠與紫色招牌，下方一條暖橘色路燈列倒映在「水面」上；整體有微弱顆粒。**比我們上一版好很多，但仍是向量剪影，缺乏手繪細節（沒有電線、水塔細節、前景物件）**。
- `shots/scene-cityscape-nature-valley.png`：日間湖谷，藍天漸層、發光太陽與放射光束、圓形灌木與松樹、遠方白頂山、小木屋、湖面反射、一隻蝴蝶與一群鳥、顆粒雜訊覆蓋。風格是**扁平向量**，色彩舒服但「像 PPT 風景」。
- `shots/scene-cityscape-default.png`：只是選擇頁（兩張卡片），無場景。（我另存的兩張誤命名截圖已刪除，PixelArt renderer 的 live 模式我未截到——只讀了原始碼。）

**學到的**：大氣透視 ramp、窗戶「個性化」、一次只翻一格的 flicker、地平線霧、warm/cool 兩端 palette + 單一 clock。
**可重用**：MIT，可直接參考/改寫 `window-grid.ts` 與 `palette.ts` 的邏輯（保留授權聲明）。但我們的目標是手繪底圖，所以只會用到「窗光狀態機」和「顏色 ramp 結構」。

---

### A4. meel-hd_lofi-engine（MIT）與 ItzAshOffcl_orion-lofi

**lofi-engine**
- 背景只是 11 張 3840×2160 的 **WebP**（`public/assets/background/bg1..11.webp`，每張 1.3~2.2MB，`file` 指令確認 VP8 3840x2160），列在 `src/lib/backgrounds.ts:1-13`；用 CSS `background-image` + `background-size: cover` + `transition: background-image 0.3s`（`src/App.svelte:57-62, 133-137`）。`public` 總共 44MB（多數是音訊）。**沒有日夜或雨的變體，沒有動畫**——只是靜態桌布。
- 另有 `public/assets/images/1~9.jpg` 為 160×160 縮圖（選擇器用）。
- `ref/` 內已有早先對它的 UI 截圖 `shots/ui-lofi-engine-*.png`（不是本次場景研究）。

**orion-lofi**（repo 本身只有 README；素材在另一 repo `ItzAshOffcl/lofi-resources`，我用 GitHub API 列了檔案樹）
- 結構：`scenes/<場景名>/{day,night,day-rain,night-rain}.mp4`，8 個場景 × 4 變體 = **32 支 mp4**，大小 0.47MB（chill-vibes/night）~6.7MB（seoul/night-rain）；部分場景 rain 與非 rain 檔案**大小完全相同**（in-the-woods、sunset-camping），代表只是複製沒有真正的雨版本。
- 切換靠按鈕換 `<video>` 來源，**日夜 = 不同影片，不是 shader**；沒有任何與真實時間/天氣的連動（README 只寫 "Seamlessly Transition Between Day, Night, and Rainy Scenes"）。
- 那些影片是 lofi.co 風格的專業動畫插畫，來源與授權未註明——**我們一律不能用**。

**螢幕截圖（我實際看到的）**
- `shots/scene-orion-default.png`：日間，暖米色牆面與大片落地窗，窗外藍天與白色建築，**斜射的陽光光斑落在床單、書桌、牆面上並有鏡頭光暈**；吊燈、植物、書架細節非常豐富；整體高飽和度暖色，窗戶有輕微亮部溢光。
- `shots/scene-orion-night.png`（點月亮按鈕）：整個房間染成**藍紫色**，窗外是粉紫色霓虹城市與黃色亮窗，窗玻璃上有模糊的雨滴暈；桌上顯示器與檯燈發出淡藍白光暈；暗部仍保留細節。**「日→夜」是整張圖的色相重新設計（暖橘→冷藍紫），不是簡單的變暗**。這是我們最該學的一點：夜晚 ≠ 調暗，而是**換一組色相 + 局部發光物件**。

**學到的**：成品場景需要 day/night/rain 四個變體；單一場景 ≥ 0.5–7MB 影片；夜晚是重新設色。我們用「索引色 + ramp」可以在不做 32 支影片的前提下達到類似效果。

---

### A5. SardineFish_raindrop-fx（MIT）

- API：`new RaindropFX({canvas, background})` → `await start()`；`setBackground(url|canvas|img|ArrayBuffer)`；`resize(w,h)`；所有 options 可在執行期修改（`ref/SardineFish_raindrop-fx/README.md:30-170`）。npm 套件 `raindrop-fx`，WebGL2。
- 可調參數兩組：模擬（`spawnInterval, spawnSize, spawnLimit<2000, slipRate, gravity 2400, evaporate, trailDropDensity…`）與渲染（`backgroundBlurSteps 3-4, mist, mistColor, mistTime, dropletsPerSecond, dropletSize, refractBase/Scale, raindropCompose smoother|harder, lightPos, specular, diffuse…`，README `:200-330`）。
- **如何疊在背景上**：水滴本身被渲染成一張 RenderTexture（RG = 法線偏移、B = 大小、A = 遮罩，`src/shader/raindrop-frag.glsl:13-17`）；背景用 `BlurRenderer` 做 mip 降採樣再上採樣得到模糊背景與霧背景（`src/renderer.ts:396-418`）；`compose.glsl:27-57` 用水滴法線偏移 UV 去**取樣背景（折射）**、再加 Lambert 漫射與 Blinn-Phong 高光，輸出 alpha = smoothstep 遮罩。`mist` 是一張會被水滴「擦掉」的模糊層（`erase.glsl`, `renderer.ts:428, 482`），模擬起霧玻璃被水痕擦開。
- **螢幕截圖 `shots/scene-raindropfx-demo.png`**：整張模糊的藍灰城市景（遠方有一支紅色信號燈、幾點暖光），上面大量玻璃水珠：大水珠會把背後景象**倒置折射**，小水珠點綴，左側有數條垂直滑痕；整體非常有「雨天車窗」感。（該 demo 背景圖來自 pixiv 作品，README 明載，不可用。）
- **對 Nook 的意義**：它做的是「**高解析度、擬真**」的玻璃水珠，直接疊在像素底圖上會風格衝突。折衷：**把底圖與水珠都渲染到 480×270 的低解析度 FBO，再最近鄰放大**；或只借用其「折射 + 擦霧」的概念自寫簡化版（水珠 = 少量 sprite，折射偏移 1–2 像素）。授權 MIT，若要直接使用需保留版權聲明。

---

## Part B：網路研究

### B1. 1041uuu（豐井 / Yuuta Toyoi）

**他是誰**：本名 Yuuta Toyoi（豐井祐太），和歌山縣熊野出身/居住（Neocha 2016 稱出生福島、居京都，Pixivision 2017 稱和歌山，來源不一致），自 2011 年起在 Tumblr 以 1041uuu 發布像素 GIF；目前獨自開發 2D 像素探索遊戲，並以 Patreon 資助創作。（來源：Pixivision 訪談、Neocha、80.lv、Tumblr 簡介，見下方 URL。）

**有明確來源的技術特徵**（以下每條都來自 Pixivision 訪談 <https://www.pixivision.net/en/a/2686> 或 Neocha <https://neocha.com/magazine/japan-pixelated/>，我逐條讀過原文）
- 工具：**EDGE2** 畫像素，**Adobe Lightroom** 調色（因為比 CSP/Photoshop 輕）；早期用 Excel 與小畫家；起初連繪圖板都沒有，只用筆電觸控板。
- **調色盤**：早期作品 **32 色**；為了訪談配圖他改成「不抗鋸齒、用鋸齒（jaggies）表現深度」，調色盤「升到 128」。他追求「沒有唯一解讀的顏色」，並會留意純色背景裡的隱藏色階。
- **簡化**：他認為像素是低解析度，所以必須畫得「容易理解」——合併相近顏色、簡化複雜形狀、**也簡化動作並降低 frame rate**（例：金魚）。
- **光**：燈與路燈**用抗鋸齒畫出形狀**，建議「從幾個白色小方塊開始，構成整幅畫面」。
- **Loop 技巧**：混用不同週期，有些物件以 **3 的倍數 frame** 循環、有些以 **4 的倍數**，使整體 loop「較不明顯」；動作元素**分散在整個畫面**，邊畫邊檢查整體動態。
- **Cinemagraph 手法**：背景（海、雲）動，前景人物靜止；常用效果是**捲動背景、雨、花瓣**。「在大致靜止的畫面中只動部分細節」是他的招牌。
- **主題**：水與都市（河面倒影、錦鯉、森林落葉、工業區蒸氣、閃爍的號誌燈、巴士上睡著的上班族）；「人不是他的興趣重點」，重在地點與氣氛；偏好「有點脫離脈絡、但單幅即完整」的場景。靈感提到《拳皇》的 2D 背景。
- **工時**：每支 GIF 約 **2 天**；選題最多花 **2 週**，且避免重複。
- 一支訪談用作品原檔約 200MB（可推知 frame 多、尺寸不小）。

**沒有找到可靠來源的項目（我不編造）**：確切畫布尺寸、frame 數、loop 秒數、fps、是否抖色（dithering）、夜晚與雨的逐步畫法。訪談與報導都沒寫。一般推論：他不以大面積抖色為特色，而以「簡化色塊 + 少量抗鋸齒光」處理光（來源只明確說光有抗鋸齒、128 色那件作品不抗鋸齒）。

**從 GIF 作品能觀察到但**未經來源確認**的（請當作假設，製作前需自己再看原作確認）**：構圖多為固定機位、略俯視的橫向 16:9 附近畫面；窗光/路燈有圓形暖色光池；雨為斜向短線多層；畫面一角通常有一個「主角物件」（自動販賣機、電車、路口號誌）。

**來源 URL**
- Pixivision 訪談：<https://www.pixivision.net/en/a/2686>
- Neocha, Japan Pixelated：<https://neocha.com/magazine/japan-pixelated/>
- 80.lv, Captivating Pixel Art From Japan：<https://80.lv/articles/captivating-pixel-art-from-japan>（只有風格描述；其中「分層做循環雪」技巧屬於 Darko Bakula，不是 1041uuu）
- Tumblr：<https://www.tumblr.com/1041uuu>
- Nextshark、Gigazine 亦有報導（未深讀）。

### B2. 其他像素動畫師與可文件化的技法

| 技法 | 內容 | 來源 |
|---|---|---|
| 色彩循環 / 調色盤時間變化（Mark Ferrari） | 一份固定的「索引圖」，不同時間只換調色盤；雨、雪、反射由手工設計的抖色圖案 + 調色盤循環做出；最適合鏡頭不動、固定物件上變色的場景 | Effect Games Q&A <https://dcmpx.remotevs.com/com/effectgames/www/PL/effect/article-Q_A_with_Mark_J_Ferrari.html>；GDC「8 Bit & '8 Bitish' Graphics」<https://gdcvault.com/play/1023586/8-Bit-8-Bitish-Graphics>（我只讀到摘要） |
| 4 frame 雨 + 濺水 + 倒影 | 10–15 條 1px 寬細線，統一斜率約 2:1；每 frame 下移 4–6px 並沿斜率偏移；出界時回繞到頂端且 X 略不同；落地濺水 4 相位（2px 橫線→4×1 空心環→分成兩點→消失）；水窪裡畫「暗一點、柔一點」的光源倒影，在偶數 frame 把整行像素左右位移 1px 做漣漪 | <https://budgetpixel.com/blog/how-to-animate-pixel-art-rain-and-reflections-in-4-frames> |
| 光池（Pokémon 類資料分析） | 路燈與窗光用**加色混合（additive）**，只會提亮不會壓暗；路燈光池約 3.5 格寬、窗光約 2.5×1.75 格；亮窗與壁燈**不吃夜間色調**，所以夜裡比整個鎮亮；夜晚調色盤共用同一個最亮色，使全鎮屬於同一片天空 | <https://blakecrosley.com/blog/pixel-art-light-weather-time>（作者自行分析，非官方） |
| 雨的節奏（同上） | 雨是「稀疏且快」：每畫面約 10 滴（大雨 24）、約 27° 傾斜、18 frame 下落 + 7 frame 濺；下雨時背景調色盤乘以約 13/16，**人物調色盤不變**，確保可讀；閃電是「把亮值推到白、暗值幾乎不動」，每道 6–8 frame，間隔 ≥61 frame | 同上 |
| 夜晚 = 不是變暗 | 夜間色以約 0.5 倍亮度、藍增加；窗光色票保持高亮 | 同上 |
| 多張 LUT + 動態光 + 法線貼圖（Graveyard Keeper） | 由美術在截圖上調出 10 張 LUT（夜、暮、晚…）；環境光顏色用漸層；每個 sprite 配法線貼圖讓動態光有體積；陰影是被旋轉的 sprite；霧用多層水平雲層 | <https://slava.lazybeargames.com/graveyard-keeper-how-the-graphics-effects-are-made> |
| 光與影基礎（Slynyrd） | 先決定光源、少量投影、陰影用藍紫而非黑 | <https://www.slynyrd.com/blog/2018/6/15/pixelblog-6-light-and-shadow> |
| 其他：waneella（東京街景、全是 GIF）、Kirokaze（12 frame 的雨天賽博咖啡店 GIF）、Valenberg | 我找不到可信的**逐步技法文章**，只有作品介紹（Boing Boing、Retronator、Inspiration Grid）。不在此處編造。若要深入，建議看 waneella 的 YouTube 過程影片與 Pedro Medeiros（saint11）的 Patreon / 部落格教學（含水、光效），我只確認這些教學存在，未逐篇讀。 | <https://boingboing.net/2015/09/17/kirokaze-pixel-gif.html>、<https://medium.com/retronator-magazine/the-mysterious-world-of-waneella-281d5b52a68>（403 無法讀取）、<https://blog.studiominiboss.com/pixelart> |

### B3. 製作路線評估（誠實版，針對一位開發者）

**共同事實**
- 1041uuu 自己一支 GIF 要 **約 2 天**（且他是專業，已有數年累積）。一個 480×270 的細緻場景，初學者手畫保守估計 **1–3 週**。這是整個專案的瓶頸，不是 code。
- US Copyright Office 2025-01 報告：純 prompt 產生的 AI 輸出**沒有著作權**，人類有「足夠的表達性創作/編排/修改」才受保護；AI 輔助或把 AI 素材放進更大的人類作品不妨礙該作品的著作權（<https://www.copyright.gov/newsnet/2025/1060.html>）。→ 若 Nook 想把場景當產品資產保護，**人手重繪的比例越高越安全**。（我不是律師，這是新聞稿層級的理解。）

#### 路線 (a)：AI 插畫 + 遮罩 + WebGL relight + 深度視差 + 雨疊加
- **品質天花板**：最高（orion 截圖那種 lofi.co 級細節），亮部光斑與細節是現在的圖像模型擅長的。
- **時間/天氣同步**：困難。單一張插畫只有「一個」時間；日→夜要靠 relight：用深度圖/法線圖、材質遮罩（天空、窗、燈、牆…）、以 shader 把天空整個換成程序天空、把窗與燈 mask 做 emissive、整體用 LUT 重新分級。**做不到 orion 那種「夜晚重新設計色相」**——除非夜晚版也另外生成一張並 crossfade（那就是 2 倍~4 倍素材，且兩張之間物件位置難以一致，需 inpainting/ControlNet 才能勉強對齊）。
- **管線**：生成（Flux/SDXL/Midjourney 等）→ 手修 → 分層（SAM 之類分割，或手動）→ 深度圖（Depth Anything V2：**Small 為 Apache-2.0，Base/Large/Giant 是 CC-BY-NC-4.0**，商用只能用 Small，<https://github.com/DepthAnything/Depth-Anything-V2>）→ 發光 mask → WebGL（PixiJS / three.js）shader：視差 + relight + 天空替換 + 雨。
- **風險**：①業主已明講「AI 味」是缺點，而 (a) 正是風格最容易被一眼辨識為 AI 的路線 ②風格/物件在變體間不一致 ③AI 輸出的版權不確定且不可獨佔 ④深度視差在細線（窗框、電線）會「果凍化」和邊緣撕裂 ⑤各 AI 服務商的商用條款需逐一核對（我未核對）。
- **判斷**：不建議作為主路線。可用於**概念草圖與配色參考**。

#### 路線 (b)：手繪/AI 輔助的像素底圖層 + 程式驅動動畫 + shader 調色盤 ramp
- **品質天花板**：取決於像素畫者。有好底圖時可到「1041uuu 式」的 90%（缺的是他手工逐格的微細節）。因為底圖低解析度，**風格天然一致**，且像素風對「瑕疵」寬容度高（簡化是 feature）。
- **時間/天氣同步**：**最強**。底圖用索引色，每個材質 ramp 在不同時間換成不同色；發光索引不吃夜間色調；雨/雪/霧/閃電都是 code。連續插值 = 平滑日夜（Ferrari 技法的現代 shader 版；Graveyard Keeper 的 LUT 概念的像素化版）。
- **管線**：Aseprite（付費約 US$20，需自行確認；或 LibreSprite / Pixelorama 免費）畫分層 → 以 master palette 的索引色匯出（每材質 ramp 5 階）→ 匯出 PNG + JSON（圖層 / 動畫 tag）→ PixiJS 或 raw WebGL2 載入 → 自訂 fragment shader：`index → ramp[time]` + 加色光池 + 低解析度 FBO + 最近鄰放大 + 輕度後處理（顆粒、暗角、bloom 只作用在 emissive）。
- **AI 的角色**：①產生構圖草稿與色彩 mood board ②用 Retro Diffusion（Aseprite 外掛，約 US$65，開發者宣稱使用授權資料訓練，我未能獨立驗證；我沒有找到跨 frame 一致性功能，也沒找到商用條款）或 PixelLab 之類產出參考，再**手工重畫**（至少 70% 重畫，才能同時解決一致性與版權）③**不要**期待 AI 直接給出索引色材質分區或動畫 frame。
- **風險**：①最大成本是人工繪製 ②索引色美術比一般像素畫多了「材質分區」的思考成本（但可從簡單的 5–8 個 ramp 開始）③手機直式畫面需要另一個構圖裁切。
- **降級方案（b-lite）**：不做索引色，只畫 **3 張關鍵幀**（白天/黃昏/夜晚）同構圖像素圖 + 一張 emissive mask，由 shader crossfade。素材量 ×3，但美術可完全自由重新設色（如 orion 夜版的色相重設）。

#### 路線 (c)：其他
1. **委託像素畫師畫底圖**，我們只做程式。1041uuu 本人有 Patreon，可以詢問授權/委託可能性（我不知道他是否接案）。預算是這條路線唯一成本，但品質與速度最佳。預估一張 480×270 日夜皆可用的底圖（含分層）市價需自行詢價，我沒有可靠數字。
2. **購買 / 授權現成像素場景包**（itch.io、Unity Asset Store）：快，但風格不獨特且可能多人使用。
3. **3D 低模 + 後處理（moli-room 路線）**：用 three.js 做等角小房間，配 bloom + tilt-shift + grade。優點：真實時間/天氣最自然、光影免費；缺點：3D 建模量大，且與使用者喜歡的 1041uuu「像素動畫日常」不是同一種美學。
4. **預渲染 mp4（orion 路線）**：品質最穩，但 32 支影片、檔案大、無法連續同步時間——與我們「real time-of-day + weather sync」目標衝突。

**路線比較表**

| | (a) AI 插畫+relight | (b) 像素底圖+code+ramp | (c1) 委託畫師+code | (c3) 3D 低模 |
|---|---|---|---|---|
| 品質天花板 | 很高但 AI 味 | 高（取決畫者） | 最高 | 中高 |
| 時間/天氣連續同步 | 弱 | **強** | **強** | 強 |
| 單人可行性 | 中（管線複雜） | 中（要有人畫） | 高（付錢） | 低（建模量大） |
| 風格一致 | 低 | **高** | 高 | 高 |
| 授權風險 | **高** | 低 | 低（需合約） | 低 |
| 符合「1041uuu 式」偏好 | 低 | **高** | **高** | 低 |

---

## Part C：建議與第一個場景規格

### C1. 建議

**採路線 (b)，並把底圖交給「人」**（自己畫 / 委託 / AI 當草稿後手工重畫）。程式部分是我們擅長的，投入集中在三件事：
1. **索引色 + ramp shader**（日夜、天氣、發光）。
2. **低解析度渲染 → 最近鄰放大**，所有程序元素（天空漸層、雨、光暈）先抖色量化進同一個 master palette，避免出現「像素圖上貼平滑高解析特效」的違和（這正是上一版與 raindrop-fx 直接疊圖會出現的問題）。
3. **許多微小、分散、不同週期的動畫**（1041uuu 的核心）。

先做**一個**場景做到極致，再談第二個。不要先做場景切換系統。

### C2. 第一個場景規格：〈雨夜窗邊書桌 / 小鎮鐵道口〉（原創構圖，非 1041uuu 作品複製）

**畫布**：邏輯 480×270（16:9），整數倍放大（×4 = 1920×1080；較小視窗 ×2/×3；非整數時以 `object-fit: cover` 取整數 scale 後裁切邊緣）。手機直式取中央 270×270 區域重新構圖（窗景為主），底圖需預留左右 105px 的「可裁切」安全邊。
**調色盤**：master palette 約 **96 色** = 12 個 ramp × 5 階 + 發光色 + 特效色。依據：1041uuu 早期 32 色、後期 128 色；我們需要時間變體所以取中。所有 ramp 避免純黑（陰影用 `#1a1633` 之類深紫）、避免純白。

**圖層（後→前）**

| # | 圖層 | 內容 | 製作方式 | 視差 |
|---|---|---|---|---|
| L0 | 天空 | 漸層 + 星 + 月 + 雲 | shader 程序生成 → Bayer 4×4 抖色量化進 sky ramp；雲為 3 張像素 sprite | 0 |
| L1 | 遠景 | 山稜 + 遠方大樓 + 煙囪紅色航空燈 | 手繪，遠景 ramp（最亮、偏天空色） | 0.02 |
| L2 | 中景 | 小鎮屋頂、鐵道、天橋、路口號誌、自動販賣機 | 手繪，亮窗用 emissive 索引 | 0.05 |
| L3 | 近景 | 電線杆、電線、屋簷、水泥牆、水窪街面 | 手繪 + 「濕街」覆蓋層（獨立 mask） | 0.10 |
| L4 | 窗框 + 窗台 + 窗簾 | 鋁窗、玻璃（透明）、盆栽、窗台上的杯 | 手繪，玻璃區透明 | 0.15 |
| L5 | 室內 | 書桌、檯燈、馬克杯、筆電/書、牆面海報、貓 | 手繪；檯燈 emissive | 0.20 |
| FX | 玻璃水珠、前景雨、光暈、顆粒、暗角 | code | — | — |

（視差只是**游標/陀螺儀輕微位移**，最大約 ±3 邏輯像素且四捨五入到整數像素，避免像素游動。）

**時間 → 調色盤 ramp（以 SunCalc 的太陽高度角 alt 做插值鍵；色票是我自訂的起點，需在實際底圖上再調）**

| 時段（alt） | 天空 頂 / 中 / 地平線 | 遠景樓 | 近景樓 | 室內牆 | 備註 |
|---|---|---|---|---|---|
| 黎明（-6° ~ +6°，日出前後） | `#3b3f73` / `#8a6fa0` / `#f2a37c` | `#8a7aa8` | `#4a4468` | `#6a5a6e` | 室內燈仍亮但漸弱 |
| 白天（> +25°） | `#5d9be0` / `#9cc6ee` / `#dff0f5` | `#8fa6c4` | `#5c6b86` | `#d8c3a5` | 檯燈關；窗光不亮 |
| 黃金時刻（+20° ~ +5°） | `#6f86c9` / `#e9a98e` / `#ffc98a` | `#b79aa8` | `#7d6477` | `#e8b98a` | 加色光池開始出現 |
| 藍調時刻（-3° ~ -12°，日落後） | `#1f2a5c` / `#46508f` / `#d98a86` | `#4a5282` | `#2b2f55` | `#4a4466` | 窗戶、路燈、檯燈亮起 |
| 夜晚（< -12°） | `#0b1030` / `#151c46` / `#2c3466` | `#232a52` | `#12142b` | `#2a2236`（燈邊 `#5a4338`） | 星、月；亮窗比例依鐘點 |

- **發光索引（不吃時間色調）**：暖窗 `#ffd9a0`、冷日光燈窗 `#bfe0ff`、鈉燈 `#ffb36b`、號誌紅 `#ff5a4a`、販賣機青 `#7be8e0`。（`#ffd9a0`/`#bfe0ff` 的暖冷對概念取自 cityscape 的 `palette.ts`，是通用色相選擇，我們可自行調整。）
- **天氣修飾**（對 ramp 做後乘）：陰/雨 → 飽和度 ×0.55、明度向 `#8f9aa8`（日）或 `#1a2030`（夜）靠 15%；霧 → 在 L1–L3 之間加 additive haze 層，強度 = `fog`。
- **插值**：關鍵幀之間以 smoothstep 在 alt 上連續內插；實際切換再套一個 0.8/s 的追趕上限（仿 moli `tod` 追向目標，`index.html:3544-3546`），讓開啟 app 時或手動預覽時是「漸變」而不是跳切。

**動態元素與 loop 長度**（邏輯步進 12 fps；混用 3 與 4 的倍數 frame 以掩蓋接縫，依 1041uuu 的做法）

| 元素 | 實作 | loop |
|---|---|---|
| 前景雨（近、中、遠 3 層） | 96×96 可平鋪斜線 tile，斜率 2:1，近層 4 frame、中層 3 frame、遠層 4 frame（遠層更短更淡） | 組合 loop = 12 frame = 1 s；每層 tile 大小互質，視覺 loop 遠超 1 s |
| 濺水 | 窗台、屋頂、水窪 4 相位（橫線→環→兩點→消失） | 4 frame，位置隨機 |
| 窗玻璃水珠 | code：6–10 顆，隨機生成、停留、下滑、消失；折射 = 偏移 1–2 邏輯像素的背景取樣；下雨量決定數量（借 raindrop-fx 的「折射 + 擦霧」概念，不用其高解析渲染） | 每顆 4–12 s，無固定 loop |
| 遠方亮窗 | 每次全城只隨機翻 1 格，約每 15–25 s（借 cityscape `window-grid.ts` 邏輯）；個別 1–2 扇日光燈窗做不規則 2 frame 閃爍 | 無固定 loop |
| 路口號誌 + 鈴聲 | 紅燈交替閃 2 frame | 2 Hz（6 frame = 0.5 s） |
| 電車通過 | sprite sheet 掠過 L2，車窗暖光；行經時地面光條與水窪倒影橫移 | 行進 12 s；間隔 90–180 s 隨機 |
| 路面車燈 | 光條 sprite 沿路移動 | 8 s |
| 水窪倒影 | 暗化版的路燈/招牌倒影，偶數 frame 整行 ±1px | 4 frame |
| 馬克杯蒸氣 | 8 frame 上升 + 擴散 | 8 frame @ 6 fps ≈ 1.33 s |
| 窗簾 | 12 frame 微擺，擺幅隨風速 | 12 frame @ 4 fps = 3 s |
| 貓呼吸 | 2 frame | 4 s |
| 檯燈光暈 | additive 光池，強度 ±3% 正弦 | 6 s |
| 雲 | 3 張雲 sprite 慢速捲動 | 240 s 回繞 |
| 招牌霓虹 / 販賣機 | 2 frame 微閃 | 隨機 5–20 s |

**時間與天氣如何掛上（資料流）**
1. `SunCalc.getPosition(now, lat, lon).altitude` 每秒更新 → 選兩個相鄰關鍵幀 + mix 值 → uniforms `uRampA / uRampB / uMix`。
2. 定位（優先序抄 moli 的設計思路）：使用者設定 → 瀏覽器定位 → 時區代表城市。
3. Open-Meteo `weather_code, cloud_cover, precipitation, snow_depth, wind_speed`（需核對商用條款，我記得商用需付費訂閱，**請在上線前確認**）→ 轉為連續值 `{rain, snow, cloud, fog, thunder, wind}`，每項以 `lerp(…, 1-exp(-dt/τ))` 平滑（τ≈20 s）。
4. 規則：
   - `rain` → 前景雨層數與不透明度（0→1：0/1/2/3 層）、水珠數量、濺水密度、雲量增加、ramp 去飽和、濕街 mask 淡入；雨停後濕街 mask 以 30 分鐘衰退（moli `W.wetness`，`index.html:3594`）。
   - `snow` → 用同一個粒子系統換 sprite，並降低 rain；地面 ramp 往白移。
   - `thunder` → 閃電：背景 ramp 亮度映射「亮值→白、暗值不變」，持續 6–8 frame，之後 ≥ 數秒冷卻；人物/貓用不吃色調的 ramp 維持可讀（Pokémon 的作法，來源見 B2）。
   - 夜間光：`alt < +2°` 時燈亮，用 hysteresis（+2° 亮 / +6° 滅）避免閾值抖動；亮窗比例依鐘點（約 19–23 時最多，凌晨 1–5 時少），每次翻一格漸近目標。
   - `?at=HH:MM&wx=rain` 偵錯參數（抄 moli 的設計，`README.en.md:47`）。
5. 後處理（低解析度 FBO 內完成，再放大）：只讓 emissive 通道做 bloom（強度日 0.2 / 黃昏夜 0.5）；顆粒 ±2%；暗角；無 tilt-shift（像素風不適合模糊）。可選：提供「reduce motion」開關，關閉視差、雨層降為 1、閃電停用。

**做法的步驟與時程估計（僅估計）**
1. 週 1：技術原型（用灰階色塊底圖驗證 ramp shader + 低解析度 FBO + 5 個動態元素）。**先不要畫圖。**
2. 週 1–2：構圖/線稿/色塊（AI 草稿可介入）。
3. 週 2–5：完成像素底圖（自繪或委託）。
4. 週 5–6：動畫 sprite 與調參。
5. 驗證：在 `?at` / `?wx` 的 5×4 組合下各截一張，逐張檢視是否「單獨看就好看」。

---

## D. 「學到的」vs「能合法重用的」

| 來源 | 授權 | 我們學到的（概念，可自由應用） | 能直接重用 |
|---|---|---|---|
| magenta_lofi-player | Apache-2.0 | 窗框挖洞 + 後層動畫、百分比定位 | 程式碼可用（保留聲明與 NOTICE）；**美術資產授權未逐檔確認，不要用** |
| norsizu_moli-room | **CC BY-NC 4.0** | 三關鍵幀 ramp、燈淡入、bloom/grade/顆粒、天氣平滑、濕度記憶、`?at&wx` 偵錯 | **無**（禁商用；也不要複製其 shader 與色票） |
| marianmeres_cityscape | MIT | warm/cool palette 結構、窗戶個性化與單格翻轉、地平線霧、Bayer 抖色量化概念 | 程式碼可用（保留 MIT 聲明） |
| meel-hd_lofi-engine | MIT（程式碼） | 4K WebP 背景的載入方式 | 程式碼；**背景圖來源未註明，不可用** |
| orion-lofi / lofi-resources | repo 無授權檔，素材來源不明 | day/night/rain × 場景的變體矩陣、夜晚重設色相 | **無**（不可用影片） |
| SardineFish_raindrop-fx | MIT | 折射取樣背景、擦霧、模糊 mip 鏈 | 程式碼可用；**demo 背景為 pixiv 作品，不可用** |
| SunCalc（mourner） | BSD-2 | 太陽位置 | 可直接用 |
| 1041uuu / waneella / Kirokaze 等 | 作品版權屬作者 | 簡化、少色、3/4 倍數 loop、cinemagraph、分散小動作、光用抗鋸齒 | **無**。技法與「風格」不受版權保護，但**不得描摹、不得複製具體構圖與物件組合**；建議如需接近其風格，先洽詢授權/委託 |
| AI 生成素材 | 依各服務條款；純 prompt 輸出在美國不受著作權保護 | — | 只當草稿/參考；進產品的素材須人工重繪 |

---

## E. 檔案與截圖索引

- 本文：`/Users/yuhuan/Documents/YZU/Study/nook/docs/research/visual-study.md`
- 截圖：`/Users/yuhuan/Documents/YZU/Study/nook/docs/research/shots/`
  - `scene-moli-day-clear.png`、`scene-moli-dusk.png`、`scene-moli-night-rain.png`、`scene-moli-snow.png`
  - `scene-cityscape-night-city.png`、`scene-cityscape-nature-valley.png`、`scene-cityscape-default.png`（選擇頁）
  - `scene-magenta-room.png`（載入畫面下的房間）
  - `scene-orion-default.png`、`scene-orion-night.png`
  - `scene-raindropfx-demo.png`
- 截圖腳本（暫存區，非專案）：`/private/tmp/claude-501/-Users-yuhuan-Documents-YZU-Study/794f3641-bbc4-4eb3-baa1-90a73f012c06/scratchpad/shot/study.mjs`、`study2.mjs`

### 研究限制（誠實揭露）
- 1041uuu 的畫布尺寸、frame 數、fps、抖色與夜雨畫法**沒有可信公開來源**；上文標為「假設」的部分請自行比對原作確認。
- 我沒有截到 magenta 的「開始後」畫面（需要點 start 才會播放音樂/動畫），也沒有截到 cityscape 的 PixelArt renderer 實際輸出。
- Retro Diffusion、PixelLab、Aseprite 價格與條款、Open-Meteo 商用條款、各 AI 服務商條款：僅為搜尋結果層級，**上線前請逐一核對**。
- 色票與秒數為設計起點，必須在真實底圖上調整。
