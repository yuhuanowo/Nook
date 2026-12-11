# Nook UI/UX 參考專案研究

> 文中的截圖與素材圖檔太大，不放在 repo：保存在 `Study/reference/nook-research/docs/research/`（同樣的相對路徑）。

研究日期 2026-12-02。研究方法：讀 `/Users/yuhuan/Documents/YZU/Study/reference/` 內的原始碼，並用 Playwright（system Chrome）在 1440×900 與 390×844 截圖 live site，再用 `getComputedStyle` 量值。所有截圖在 `docs/research/shots/ui-*.png`，每一張都實際打開看過。

重要前提（先講結論）：

- 第一版看起來「泛用、像 AI 做的」，原因是它偏離了最接近目標的參考。真正貼近目標（全版面動漫場景 + 極少 UI + 底部單一暗色膠囊列）的只有 **Orion Lofi** 和 **lofi-engine**，再加上 **Fokus** 的版面哲學與 **RelaxingClock** 的大時鐘。其餘（darshak、pomorodo、blanket-web、moodist 現行版）是「儀表板／卡片格」風格，是反面教材。
- `ItzAshOffcl_orion-lofi` repo 內**只有 README**，沒有原始碼。它的數值全部來自 live site 的 computed style 與公開的 minified bundle（`/assets/index-CrhQ3ArQ.js`、`index-CfVehnCN.css`），因此 file:line 改以「元件 class / bundle 元件名」標示。
- 沒有任何參考專案實作「場景上的白色圓環 hotspot」。第 3 節裡該項的數值是從 lofi-engine 與 Orion 的相近元素推導，並標明為推導。
- 也沒有任何參考把大時鐘放在「頂部置中」。Fokus 與 RelaxingClock 都是視窗正中央。頂部置中來自站長貼的 lofi.co 目標圖，不是來自參考 repo。

---

## 1. 逐專案分析

### 1.1 Orion Lofi（lofi.co 複製品；最高優先）

Live：https://orion-lofi.web.app 。技術：React + Tailwind + shadcn/ui（Radix Menubar / Popover / Dialog）。

**截圖清單**

| 檔案 | 我實際看到的內容 |
|---|---|
| `ui-orion-default.png` | 全版面一個米色白天的動漫臥室（窗戶、書架、書桌），沒有任何 UI 遮擋場景。左上角小字「✦ Orion Lofi」（白色手寫體、有黑色陰影）。底部置中一條很小的暗色橫列（約 466×36），內有 9 個白色圖示：月亮、上一首、播放、下一首、音符、綠色圓形場景縮圖、打勾、時鐘、資訊。沒有時鐘、沒有文字曲名。 |
| `ui-orion-music.png` | 場景已切成夜晚（紫藍色調）。底列上方（緊貼，間距 4px）彈出一張 288×320 的純暗色卡片：標題「Mood」，三個 Chill/Jazzy/Sleepy 按鈕（描邊 2px 半透明白），「Volume」滑桿，「Sound Effects」雨聲/打字聲滑桿。卡片可捲動。 |
| `ui-orion-scene.png` | 點場景縮圖後，在底列上方彈出 320×213 小卡：標題「Scenes」，一張 Cozy Studio 縮圖（有 2px 白框、底部黑色漸層、置中斜體標題）、左右兩個圓形箭頭。是 carousel，一次一張。 |
| `ui-orion-todo.png` | 點打勾後，背景被壓成近黑（overlay black/80），正中央出現 512×384 的 Todo Dialog：半透明深色毛玻璃（有細白框、圓角 8px），標題「Todo List」、副標、輸入框 + 白色「＋」按鈕、右上 ×。 |
| `ui-orion-pomodoro.png` | 點時鐘後，在底列上方彈出約 288×320 暗色卡：標題「Pomodoro Timer」、大圓環內「25:00」、「It's Focus Time!」、播放與重設兩顆灰色方鈕。是 popover，不遮背景。 |
| `ui-orion-info.png` | 點資訊後，與 Todo 相同的置中 Dialog，內容為 About / Creator 區塊（半透明灰卡片）。 |
| `ui-orion-mobile.png` | 390×844：場景被置中裁切（只看到房間左側的窗與書架），仍然全版面。底列變成 340 寬（左右各 25px），圖示間距收緊，圖示變大（相對視覺）。左上標題仍在。 |
| `ui-orion-mobile-music.png` | 手機上音樂 popover 仍是 288 寬，貼在底列上方，場景在其後仍可見。 |

**預設畫面可見的東西**：場景影片、左上 logo（`top-1 left-1`，25px sparkle 圖 + 16px 粗體手寫字，`text-shadow 0 1px 10px #000`）、底列。僅此。

**控制位置**：全部在底部單一 `role=menubar` 列。DOM：`absolute bottom-2 left-1/2 mb-4`（外層）→ `absolute bottom-2 z-10`（內層）→ `div.flex.h-9.items-center.space-x-1.rounded-md.border.bg-primary.p-1.shadow-sm`。

**實測數值（1440×900）**

- 列：x=487, y=832, **466×36**（約視窗寬 32%）；底邊距視窗底 32px。bg `rgb(24,24,27)`（zinc-900，不透明）、border `1px rgb(228,228,231)`（zinc-200，亮白細框）、radius 6px、padding 4px、shadow `0 1px 2px rgba(0,0,0,.05)`。
- 每顆按鈕 `px-3 py-1`（手機 `px-[5px]`），圖示 24×24（Material Symbols，fill `#e8eaed`），hover `scale-110`，月亮圖示有 `drop-shadow(0 0 10px rgba(255,255,255,.6))`。圖示切換時 `transition-transform 300ms`。
- Popover：`w-72 h-80 p-4 rounded-md bg-primary text-secondary shadow-md`，`side=top`，`mb-1`，動畫 `0.15s enter`（Radix：fade-in + zoom-in-95 + slide-in-from-bottom-2）。
- Dialog：`fixed left/top 50%`，`max-w-lg h-96 p-6 gap-4`，`border bg-primary/30 backdrop-blur 24px`，radius 8px，transition 0.2s；overlay `fixed inset-0 bg-black/80`，同為 0.15s enter。
- 字體：Google Fonts `Playwrite GB S`（標題/標籤，手寫風）+ `Quicksand 300–700`（內文）。標題 16px、bold。
- 色票（CSS variables）：`--primary 240 5.9% 10%`（#18181b）、`--secondary 240 4.8% 95.9%`（#f4f4f5，文字）。

**場景渲染**（bundle 元件 `KC`）：同一場景疊 **4 個** `<video>`：`day.mp4`、`day-rain.mp4`、`night.mp4`、`night-rain.mp4`（CDN `cdn.jsdelivr.net/gh/…/scenes/<name>/`），全部 `absolute inset-0 object-cover`，用 `opacity-100/0` 切換，`transition-opacity duration-1000 ease-in-out`。桌面 `lg:w-full`，小螢幕 `w-auto` 加 `overflow-x-auto`（所以手機是置中裁切）。載入中顯示一個 loading 覆蓋層，載完才移除。場景選擇器是縮圖 carousel。

**好在哪**：預設螢幕幾乎空白，場景是主角；所有功能收進一條底列；panel 全在底列上方彈出，位置離觸發器最近；日夜雨切換用 1 秒 cross-fade 而不是硬切。
**差在哪**：底列用 shadcn 預設的 zinc-900 + 亮白邊框，很「模板」；沒有大時鐘；沒有曲名；圖示是預設 Material 樣式；popover 內容簡陋（純文字+預設滑桿）；Dialog overlay 80% 黑太重。

---

### 1.2 lofi-engine（MIT；第二優先）

Live：https://lofi-engine.vercel.app 。Svelte + Tone.js。原始碼 `src/`。

**截圖清單**

| 檔案 | 我實際看到的內容 |
|---|---|
| `ui-lofi-engine-main.png` | 全版面手繪森林插畫。頂部置中一顆小膠囊（四個雨/雷/森林/營火圖示，半透明黑 + 模糊）。畫面正中下方一顆 70px 白色圓形播放鈕。其下一條小膠囊（和弦進行點陣 + 重新產生圖示）。右下角四顆小圖示字鈕（Focus / Tasks / 禪 / 設定）。其餘全空。 |
| `ui-lofi-engine-wheel.png` | 按住畫面中央的 40px 觸發鈕，9 顆 56px 圓形縮圖環狀展開（每顆內有數字），中央顯示紅色「Cancel」。是「軌道輪盤」選曲，不是清單。 |
| `ui-lofi-engine-hover.png` | 底部右側 Focus / Tasks 的 hover：背景微亮（`rgba(255,255,255,.1)`）。tooltip 為 10px 字、暗底小圓角（本次截圖時滑鼠已移開，未見到 tooltip，數值取自原始碼）。 |
| `ui-lofi-engine-focus.png` | 置中面板 480 寬、圓角 20px、半透明深色毛玻璃；內容：「● Focus」小標、巨大等寬「25:00」（約 132px、weight 300）、進度條、白色「Start」膠囊鈕、Settings / Stats 手風琴。背景場景被模糊但仍可見。 |
| `ui-lofi-engine-tasks.png` | 同樣風格的置中面板：「Tasks」標題、輸入框 + 白色 Add 膠囊鈕、空狀態提示。 |
| `ui-lofi-engine-settings.png` | 800 寬雙欄大面板，圓角 20px，同玻璃質感：左欄 Background 縮圖輪播、Immersion 分段鈕、Language 膠囊；右欄各音量滑桿。 |
| `ui-lofi-engine-zen.png` | Zen 模式：**整個 UI 消失**，只剩右下角一顆 28px 小圖示可以退出。畫面是純插畫。 |
| `ui-lofi-engine-mobile.png` | 390 寬：頂部膠囊變寬（61.2vw → 實際約 1/2 以上寬）、圖示變大；底部：播放鈕置中，進度膠囊在下，Focus/Tasks/禪/設定改為底部置中一排。場景置中裁切。 |
| `ui-lofi-engine-mobile-info.png` | 首次進入會先出現的 Info 面板（手機 90vw，圓角 20px 玻璃面板，內容為 Credits）。 |

**進站會先看到一個 Info 面板**（`ui-…-mobile-info.png`，桌面版面積 55vw×75vh、圓角 20px、`glass`），Esc 關閉。這是它唯一的「引導」。

**實測與原始碼數值**

- 玻璃 token：`src/styles.css:2-4`：`--glass-background: rgba(0,0,0,.3)`、`--glass-hover-background: rgba(255,255,255,.1)`、`--glass-blur: 10px`。所有浮動元素共用 `.glass`（`styles.css:100-104`）。
- 頂部環境音膠囊：`src/lib/components/Controls/index.svelte:35-50`：`top:30px; left:50%; height:36px; padding:3px 10px; gap:20px; border-radius:36px`。實測 186.5×42、y=30。圖示鈕 26.64px 圓形。
- 播放鈕：`src/lib/PlayButton.svelte:511-`：70×70、白底黑圖示、圓形、`bottom:70px`、`box-shadow 0 4px 8px rgba(0,0,0,.2)`；hover `0 0 10px rgba(0,0,0,.5)`。
- 和弦膠囊：`PlayButton.svelte:563-`：`bottom:16px; padding:5px; border-radius:12px`，字 12px，未啟用 `rgba(255,255,255,.45)`、目前 `#fff`。實測 340×38。
- 右下功能鈕：`src/lib/components/Focus/FocusPanel.svelte:115-135`：`right:20px; bottom:15px; gap:3px`；鈕 `height:28px; radius:6px; padding:0 9px; font-size:11px`；hover 用 glass-hover。手機（≤700px）改 `left:50%; bottom:7px; translateX(-50%)`（`:184-`）。
- 置中面板 modal：`FocusPanel.svelte:164-`：`position:absolute; inset:0; display:grid; place-items:center; background:#00000038`（約 22% 黑，**很輕**，場景仍可見）；點背景關閉（`on:click|self`）。
- Task/Timer 面板：寬 `min(480px,80vw)`、padding `34px 28px 28px`、radius 20px、`box-shadow: 0 16px 45px #0008`（`TaskPanel.svelte` `.panel`）。Timer（`TimerView.svelte` `.timer`）：`border:1px solid #ffffff32; background:#101010dc; backdrop-filter:blur(18px)`；大字 `font: 300 clamp(62px,12vw,132px)/1 ui-monospace; letter-spacing:-.06em`；階段標籤 12px、`letter-spacing:.08em`、大寫；進度條高 6px。
- Settings dialog：`Controls/Settings/index.svelte:151-`：`<dialog>`，寬 `min(800px,100vw-32px)`、padding 24px、radius 20px、`box-shadow:0 24px 80px #00000050`；`::backdrop #00000060`（`:177`）；開啟動畫 `show .2s ease-out`（`:231`，`translateY(-10%)→0` + opacity）。
- Info 面板：`InfoBox/Info.svelte:147-`：`width:55vw; height:75vh; border-radius:20px; padding:0 15px`；分頁膠囊 `border-radius:9999px; background:rgba(255,255,255,.1)`，啟用 `rgba(255,255,255,.16)`。
- Tooltip：`Tooltip.svelte:114-`：`padding:4px 8px; radius:6px; font:600 10px; box-shadow:0 4px 6px rgba(0,0,0,.3); transition: left .1s ease-out, opacity .3s`。
- 軌道輪盤：`TrackList/index.svelte:` 觸發鈕 40px、選項 56px 圓形縮圖、`transition: transform/opacity/box-shadow 140ms ease`；選中 `box-shadow: 0 0 0 3px white, 0 8px 20px rgba(0,0,0,.4)`（`.track-option.targeted`）。
- 字體：`Inter, Avenir, Helvetica, Arial, sans-serif`，16px/24px（`styles.css:5-8`）。
- 滑桿：軌道高 5px `#00000070`、圓角 10px；thumb 13px 白色圓、`box-shadow: 1px 2px 4px 2px #00000060`（`styles.css` `::-webkit-slider-*`）。
- 場景：`App.svelte:127-`：`<main id="bg">` 的 `background-image`、`size:cover`、`transition: background-image .3s ease`；載入時顯示 24px 白色轉圈（`border 2px rgba(255,255,255,.35)`、`animation .8s linear`）。
- 鍵盤：Space 播放/暫停（`PlayButton.svelte:165-170`）、`J` 開關設定、`Esc` 開關 Info、`←/→` 換背景、`K` 停掉全部環境音（`TrackList/index.svelte:196`）、`Ctrl+R` 重新開始（Info 的 Shortcuts 分頁，見 `ui-lofi-engine-…`首次畫面）。
- Zen：`Controls/index.svelte:` `.controls.zen{visibility:hidden}`，除了雨聲動畫外全部隱藏。

**好在哪**：玻璃質感統一（一個變數控制全部）；所有面板都是置中 20px 圓角毛玻璃，視覺一致；Zen 模式把介面完全拿掉；overlay 很淡所以不會「切斷」場景；單一白色大播放鈕是清楚的主要動作。
**差在哪**：UI 小而分散（右下 11px 字很難點）；手機版面板擠；背景是靜態圖不是動畫；沒有時鐘。

---

### 1.3 RelaxingClock（站長最愛；Svelte；無授權 → 只學習）

Live：https://relaxingclock-com.netlify.app 。原始碼 `app/src/`。

**截圖清單**

| 檔案 | 我實際看到的內容 |
|---|---|
| `ui-relaxingclock-default.png` | 近黑底（`rgb(20,20,20)`）上一排巨大等寬數字「21 10 44」（時 紅色並帶白色 2px 偏移影子、分/秒 近白 `#f5f5f5`）。數字寬約 970px、高約 160px、佔視窗寬 67%。下方小字「Select your clock style」+ 「Classic」白底膠囊 + 左右小三角 + 「12H / 24H」（24H 有白色底線）。背景是極淡的等高線 SVG 裝飾。右上角唯一的小圖示是全螢幕鈕。其餘全空。 |
| `ui-relaxingclock-style3.png` | 切到「Metropolis」：時（紅）與分（白）垂直堆疊，中間一顆白圓點，其餘不變。 |
| `ui-relaxingclock-style5.png` | 「Pixel」（實為類比）：同心圓刻度盤，中間顯示小時，紅色圓圈圈出目前分鐘。仍然只有時鐘。 |
| `ui-relaxingclock-screensaver.png` | 閒置 20 秒後：樣式選擇器完全消失，時鐘上移，只剩時鐘與右上全螢幕鈕。（截圖時選的是同心圓樣式。） |
| `ui-relaxingclock-scroll1.png` | 向下捲動：站名「Relaxing Clock」大標（Comfortaa）+ 圓角框的 Timer / Alarm / Pomodoro 設定區塊。左下角出現縮小半透明的迷你時鐘「21:10」，右下提示「?: Show keyboard shortcuts」。**設定全部放在首屏下方**，不佔首屏。頁面總高 4970px。 |
| `ui-relaxingclock-shortcuts.png` | 按 `?` 開的置中暗色圓角（約 12px）面板，標題 Comfortaa，分組卡片（Clock / Alarm 橘 / Pomodoro 紅）。 |
| `ui-relaxingclock-mobile.png` | 390 寬：只看得到一組巨大「11」（約 280px 高），其餘被裁掉。下方選擇器完整。這是實作瑕疵：`#big-clock` 實測寬 8640px、`translateX` 以百分比移動，手機被強制用 Metropolis 樣式（`StyleSelectionBox.svelte` `$mobileStatus`），但截圖顯示並未正確呈現完整時間。 |

**實測數值**

- 時鐘：`#big-clock` 字體 `monofur, monospace`，**240px**（`tailwind.config.js:61` `giant-1: 15rem`，`lg:`；較小螢幕 `giant-0.5: 12rem`），weight 600，letter-spacing 2px，色 `rgb(245,245,245)`（`Clock.svelte:47`）。時（`Hours.svelte`）用強調色 + `text-shadow: 2px 2px #fff`；有背景圖時改用 `text-shadow: 0 0 20px var(--secondary)`、opacity .9（`Clock.svelte:62-65`）。
- 位置：`#clock` 為 `h-full flex flex-col justify-center items-center`（`Home.svelte`），也就是**垂直水平置中**；樣式選擇器 `absolute top-2/4 mt-36`（距中心下方 144px，`StyleSelectionBox.svelte:92`），文字 DM Mono 20px。
- 色票：`tailwind.config.js:21-45`：背景 `rgb(20,20,20)`、次級 `rgb(63,63,63)`、第三 `rgb(40,40,40)`、強調底 `rgb(245,245,245)`、文字 `rgb(245,245,245)`、次要文字 `rgb(100,100,100)`。
- 字體：clock 預設 `monofur`（另有 Courier Prime / Sono / Workbench / LXGW WenKai Mono TC 可切換）；UI `DM Mono`；標題 `Comfortaa`。
- 動效：樣式切換 `anime` `translateX` 750ms `easeOutElastic(1.5, 1)`（`utils/animations.ts:5`）；12/24H 切換時 `rotateX 0→360` 500ms；點時數 `scale 1.2` + 左右搖擺 500ms；其他淡入淡出 `transition: opacity .3s linear`。
- **閒置/Screensaver**：`App.svelte:29` `screenSaverHandler.set(20*1000)`——20 秒無操作 → 樣式選擇器 `opacity:0`（`.fade` 0.3s linear）、時鐘整體 `translateY(-2.5rem)` 1 秒 `cubicBezier(.37,0,.63,1)`（`Home.svelte` `screenSaverApply`、`utils/animations.ts:6`）、時鐘 `opacity .75`、`text-screen-saver rgba(245,245,245,.45)`。**喚醒只綁在 click**（`Home.svelte` 的 mousemove/wheel 寫成 `disableScreenSaver;` 少了括號，等於沒作用）——所以滑鼠移動不會喚醒，這是瑕疵，Nook 應綁 mousemove。
- 全螢幕鈕：`FullScreenBtn.svelte`：`hidden xl:inline absolute top-0 right-0 m-1 mx-2`，圖示 20px，唯一常駐 UI。
- 鍵盤：`←/→` 換時鐘樣式（`StyleSelectionBox.svelte:53-`，僅在焦點在 body 時）、`?` 開 Shortcuts（`App.svelte`）、`Alt+A` 設鬧鐘、`Alt+F` 番茄鐘。
- 背景圖模式：`Home.svelte` `.clock-bg-image { border-radius: 0 0 25px 5px }`，底部用 `linear-gradient(180deg, transparent 70%, var(--primary) 100%)` 漸層接到下面的設定頁。

**好在哪**：這就是「少即是多」的極致——首屏只有時鐘與一顆全螢幕鈕；設定頁在首屏**下方**，不存在於畫面上；閒置時連剩下的 UI 都淡出；時鐘巨大到成為視覺主角。
**差在哪**：背景單調（沒有場景）；手機版有裁切 bug；喚醒機制有 bug；時鐘樣式選擇器常駐在時鐘下方（20 秒前一直可見）。

---

### 1.4 moodist（MIT）

Live：https://moodist.mvze.net 。Astro + React。**現行版已經大改**（與常見舊版不同），目前是**淺色、直角、卡片格**。

**截圖清單**

| 檔案 | 我實際看到的內容 |
|---|---|
| `ui-moodist-default.png` | 上半部是一張寫實風格的藍天草坡全版面 hero 圖（底部白色漸層淡出），圖上有 Fraunces 襯線大標「Ambient Sounds For Focus and Calm」、副標、「84 ambient sounds」玻璃標籤。往下是淺灰白頁面：「Browse sounds」+ 分類格。右下角固定兩個控制：黑色膠囊「Play a mix」+ 45px 圓形漢堡鈕。 |
| `ui-moodist-scrolled.png` | 捲動後：分類卡 3 欄直角卡片、置中黑色「Play」膠囊、各聲音卡片（52px 斜線紋圖示欄 + 名稱 + 愛心 + 滑桿）。左下出現回頂圓鈕。 |
| `ui-moodist-menu.png` | 按 `Shift+M`：右上角下拉選單 270 寬、直角、白底細框，每列圖示 + 名稱 + 快捷鍵（`Shift+P` 番茄鐘等）。 |
| `ui-moodist-pomodoro.png` | 按 `Shift+P`：置中直角白色 Modal（約 500 寬），背景變灰（`rgb(9 9 11 / 65%)` 蓋在 hero 上）。內有分段 tab、`00:25:00`、重設/播放。 |
| `ui-moodist-mobile.png` | 手機：hero 全版面，下方分類卡 2 欄，右下 Play a mix + 漢堡仍固定，「Play」膠囊跟它們疊在一起（有重疊瑕疵）。 |

**關鍵數值**

- 工具列：`toolbar.module.css`：`position:fixed; bottom:20px; width:100vw`；選單鈕 `45×45; border-radius:50%; border:1px solid var(--color-border-strong); background:var(--color-surface)`（`menu.module.css`）。
- Modal：`modal.module.css`：`.overlay{ background: var(--color-backdrop)}`（`color.css:34` `rgb(9 9 11 / 65%)`）；內容 `max-width:500px; padding:20px (top 40px); border:1px solid; border-radius:0`；動畫用 `motion/react`：`fade + slideY(20)`，`duration 300ms`（`modal.tsx`）。
- 色票：zinc 階（`color.css`）：`#fafafa … #09090b`；背景 `neutral-950`、surface `neutral-900`；light 主題 surface `#fff`。字體 Inter / Inter Tight / Fraunces（`typography.css`）。
- 鍵盤：全部 `Shift+字母`（`menu.tsx:105-117`）：M 選單、P 番茄鐘、F、T、C、N、B、G 設定、D 主題、H 說明。

**好在哪**：快捷鍵很完整；hero 圖 + 大襯線字有質感。
**差在哪（對 Nook）**：這是「內容網頁」不是「沉浸 app」，一頁很多東西；直角 + 灰白是反目標。只適合參考「Shift+字母」快捷鍵策略與 Modal 淡入+上滑 300ms。

---

### 1.5 Fokus（Vedjamkar_fokus；純 HTML/JS，用 `python3 -m http.server 8811`）

**這個專案的 `styles.css` 開頭註解明講：「Stage layout (after Flocus): a full-screen scene; wordmark + quote on top, the clock or timer dead centre, tool buttons bottom-left, modes + settings bottom-right. Everything else lives in popovers (small) or the sheet (a full app window) and only appears when called.」** ——這句話正好就是站長要的哲學。

**截圖清單**

| 檔案 | 我實際看到的內容 |
|---|---|
| `ui-fokus-default.png` | 首次進入是一個「Set up FOKUS」的全螢幕引導 sheet（左側導覽、右側表單卡片，米色、衬线標題）。這是第一次體驗的反面教材（先堵住場景）。 |
| `ui-fokus-main.png` | 關掉引導後：全版面平面向量日落山景；左上襯線斜體 wordmark「fokus」；右上斜體名言；正中央問候語「Good evening. / Nothing due today.」+ 巨大襯線時鐘「9:14」（132px）；時鐘下方一張小卡「Set up your library」；**底部左**一排 6 顆 36×36 的小方形圖示鈕（任務、音樂、一起讀、筆記、科目、行事曆）；**底部右**：連續天數、4 段模式切換（Ambient/Home/Focus/Room，被選中的是紅色圓形高亮、下方出現 12.5px 小字標籤）、魔法棒、設定、全螢幕。 |
| `ui-fokus-music.png` | 按左下音樂鈕：一張 460 寬的面板從左下**貼在該排工具列上方**升起（bottom 80px），內含「Music」標題、播放控制、YouTube 預覽黑框、貼連結輸入、曲目清單。該排的音樂鈕變紅色。場景與時鐘仍可見。 |
| `ui-fokus-ambientmode.png` | Ambient 模式：整張全版面動畫（Lofi Girl 直播，YouTube iframe）。只剩左上 wordmark、右上名言、底部兩排圖示。時鐘與卡片隱藏。 |
| `ui-fokus-focusmode.png` | Focus 模式：問題「What do you want to focus on?」、Focus / Short break / Long break 斜體分頁、`25:00` 巨大襯線、三顆方形控制鈕（播放/重設/快轉）。 |
| `ui-fokus-roommode.png` | Room 模式：three.js 等距小房間（書架、書桌、窗外夜景、貓、唱片機），頂部浮出一條計時工具列。房間物件上浮著**文字標籤**：Due、Calendar、Subjects、Timer、Streak、Tasks、Notes、Focus、Music、Studio、Weather——每個標籤標示「點這個東西會開什麼」。這是本次研究中最接近「場景上的 hotspot」的實作。 |
| `ui-fokus-mobile.png` | 手機首次進入的 Set up sheet（頂部橫向導覽，卡片單欄）。 |

**實測數值（`styles.css`）**

- 設計 token（`:5-30`）：`--r-btn:12px; --r-pop:18px; --blur:blur(14px); --blur-pop:blur(20px)`；按鈕底 `color-mix(accent 22%, rgba(8,8,16,.42))`（深色場景）；pop 底 `rgba(15,15,24,.94)`；`--pop-shadow: 0 24px 60px rgba(0,0,0,.35)`；字 `Plus Jakarta Sans`，顯示字體可換 `Fraunces`；`--accent:#c2593b`。
- 上緣：`.topbar{position:fixed; padding: 34px 46px 0}`（`:67`）；wordmark 34px/800/-.04em（`:70`）；名言 19px/max-width 340px。
- 中央：`.center{position:fixed; inset:0; display:grid; place-items:center; padding:120px 20px 110px}`（`:77`）；時鐘 `font: var(--w-display) clamp(76px, 11vw, 132px)/1`，`letter-spacing:-.045em`（`:81`，實測 132px、Fraunces 560）；問候 `clamp(22px,2.6vw,28px)`。
- 角落工具：`.corner{position:fixed; bottom:30px}`、`.bl{left:46px}`、`.br{right:46px}`、`gap:9px`（`:121-123`）；`.sq` 50px（`.sm` 36px），radius 12px，`backdrop-filter`（`:110`）；`.seg` 36px 高，按鈕 34×36，圖示 17px，選中是 40px 紅色圓（`:124-128`）。
- Popover：`.pop{position:fixed; left:30px; bottom:80px; width:min(460px,100vw-32px); max-height:calc(100vh - 150px)}`（`:141`）。
- 背景：`.bg-photo{ transition: background .6s ease }`，可放 `<img>`/`<video>`/YouTube iframe（`width:max(100vw,177.78vh)` 填滿並 `scale(1.02)`）；疊 `grain`（`opacity .2; mix-blend-mode:overlay`）與 `.bg::after rgba(0,0,0,var(--dim))` 調暗層。
- Room 標籤：`room.js:945-963` `tagSprite` 以 three.js Sprite 做浮動文字標籤，`tags.visible = S.labels`（可關閉）。

**好在哪**：版面哲學正確且寫在註解裡；工具分左右兩角、不堆在一起；面板從觸發鈕上方升起；四種模式讓同一介面能換「全空/時鐘/專注/房間」。
**差在哪**：預設進入先給大型 onboarding；平面向量場景不是動漫插畫；鈕底色隨強調色混合，在不同場景可讀性不穩。

---

### 1.6 其他（反面教材 / 局部參考）

**darshak008_LofiStudyRoom**（`ui-lofistudyroom-default.png`、`-mobile.png`）。Live：https://lofi-study-room.vercel.app 。看到：奶油色頁面，三欄/兩欄方塊儀表板——左欄 Timer 卡（像素字 `25:00`）與 Tasks 卡，右欄是一個**用 CSS 畫的窗戶**（藍天+黃色太陽，不是插畫），下方 Generative Mixer 滑桿；右上一個「Lofi Girl OFF」黑色膠囊 + 圓形月亮鈕（切換影片背景，`app/page.tsx:674` 有 `/videos/lofigirl.mp4`）。卡片是粗黑邊 + 偏移硬陰影。**預設是儀表板，不是場景**；是最像「第一版」的反面教材。手機版變成單欄卡片堆疊。

**weinisi0420_pomorodo-study-timer**（`ui-pomodorostudy-default.png`、`-mobile.png`）。Live：https://pomorodo-study-timer.vercel.app 。看到：像素風頁面——頂部一整排膠囊/籤（日期、循環、專注分鐘、連續天數、雨 OFF、燈 DAY、全螢幕），中間是像素窗戶 + 桌面（燈、貓、咖啡），下方計時器卡與混音卡。可以捲動。數值：`src/index.css`：`.pixel-box{border:3px solid #2B2D42; box-shadow:4px 4px 0 #2B2D42}`、`.pixel-btn` hover 位移 `translate(-1px,-1px)` active `translate(2px,2px)`（`:13-45`）；字體 Press Start 2P / Silkscreen / VT323。頂部 7 個籤在手機上折成 4 排，擠掉了場景。
**可學**：像素按鈕的 active 按壓位移（但風格與 Nook 不同，不要用）。

**mkalmousli_blanket-web**（`ui-blanket-default.png`、`-mobile.png`）。Live：https://mkalmousli.github.io/blanket-web/ 。看到：淡綠底畫布置中一個 560px 最大寬的小「機台」：標題列、情境籤、5 欄聲音方塊（106×74）、底部播放條。`css/retro.css` 以 `* { border-radius:0 !important }`、2px 邊框、`2px 2px 0` 偏移陰影做復古皮膚；字 Patrick Hand。`layout.css`：全頁 `overflow:hidden`、`.app` 以 flex 垂直置中、**面板為底部抽屜**：手機 `.sheet` 從底部滑出（`border-radius:22px 22px 0 0`，`height:min(560px,86dvh)`），≥700px 變成置中 560px 對話框（`transform .2s`）；backdrop `rgba(0,0,0,.45)`、`.2s`。
**可學**：手機底部抽屜 / 桌面置中對話框的自適應；其餘不適用。

---

## 2. 共同模式（好的幾個專案的共通點）

1. **預設畫面幾乎什麼都沒有。** Orion：場景 + 左上 logo + 一條底列。lofi-engine：場景 + 3 個小膠囊。RelaxingClock：只有時鐘 + 一顆全螢幕鈕。Fokus：wordmark + 名言 + 時鐘 + 兩排小圖示。沒有任何一個在預設畫面放卡片、面板、側欄。
2. **場景是全版面 `object-cover`，UI 只是疊在上面的玻璃。** Orion 用 `<video>` 疊層；lofi-engine 用 `background-size:cover`；Fokus 用 `<img>/<video>/<iframe>` 並加 grain 與調暗層。
3. **控制集中在邊緣，不在場景中央。** Orion 底部置中一條；lofi-engine 上中、下中、右下；Fokus 左下 + 右下。不遮住場景視覺重心。
4. **面板「按需出現」，並貼近觸發鈕。** Orion/Fokus 的小面板（音量、場景、音樂）從觸發鈕**上方**彈出；大面板（待辦、設定、Info）才是置中 dialog，並且 overlay 淡（lofi-engine `#00000038`、設定 `#00000060`）或場景仍可見。
5. **面板風格 = 暗色半透明 + backdrop blur + 大圓角。** lofi-engine `rgba(0,0,0,.3)+blur(10px)+radius 20`；Fokus `rgba(15,15,24,.94)+blur(20px)+radius 18`；Orion Dialog `bg/30+blur(24px)`。
6. **動效短而一致。** Orion popover 150ms；lofi-engine 設定 200ms ease-out、輪盤 140ms；Fokus 背景 600ms；Orion 場景 cross-fade 1000ms ease-in-out；RelaxingClock 淡出 300ms linear。
7. **「沉浸退出」機制。** lofi-engine Zen（隱藏全部）、RelaxingClock 20 秒 screensaver、Fokus Ambient 模式。
8. **快捷鍵。** Space 播放、Esc 關閉、←/→ 換場景/樣式（lofi-engine、RelaxingClock），Shift+字母（moodist），`?` 說明（RelaxingClock）。
9. **場景上的互動點要有文字說明。** Fokus Room 的浮動標籤（Due/Calendar/Timer…）。

反例共通點（darshak、pomorodo、blanket-web、moodist 現行版）：預設畫面就是「卡片/儀表板/網格」，場景只是其中一格或根本沒有；粗邊框、偏移硬陰影、直角——全都是「功能面板」而非「氛圍」。

---

## 3. Nook 預設畫面與面板規格（以參考為依據）

標記說明：`[O]`=Orion、`[E]`=lofi-engine、`[R]`=RelaxingClock、`[F]`=Fokus、`[M]`=moodist、`[T]`=站長貼的 lofi.co 目標圖、`[推導]`=沒有參考直接支援、由相近元素推導。**參考之間意見不一致處我會明說並選一個。**

### 3.1 圖層與預設畫面（1440×900 為準）

| 項目 | 規格 | 來源 |
|---|---|---|
| 預設可見 | 場景 + 頂部大時鐘 + 3–4 個 hotspot 圓環 + 底部單一暗色圓角列。**其他一律不顯示**（沒有側欄、卡片、標題、左上 logo）。 | `[T]`；與 `[O]`/`[E]`/`[R]` 的極簡一致 |
| 場景層 | `position:fixed; inset:0`，`<video>`/`<img>` `object-fit:cover`。日/夜/雨用疊層 + opacity 切換，**`transition: opacity 1000ms ease-in-out`**。 | `[O]` 4 個疊 `<video>` + `duration-1000 ease-in-out` |
| 載入 | 載入中顯示 24px 轉圈（`2px solid rgba(255,255,255,.35)`、top 白、`.8s linear`）置中，載完淡入。 | `[E]` `App.svelte:127-160` |
| 手機場景 | 場景置中裁切，不縮放變形。 | `[O]` mobile、`[E]` mobile |
| 調暗層（可選） | 場景上疊 `rgba(0,0,0,var(--dim))`，預設 `--dim:0`。 | `[F]` `.bg::after` |
| 顆粒（可選） | 不使用（動漫插畫上會髒）。 | `[F]` 有，但為向量底圖用，不採用 |

### 3.2 時鐘

| 項目 | 規格 | 來源 / 備註 |
|---|---|---|
| 位置 | 水平置中，**頂部**：`top ≈ 8vh`（1440×900 約 72px 處為文字頂）。 | `[T]`。**參考不一致**：`[F]`、`[R]` 都放視窗正中；Nook 依 `[T]` 放頂部，因為正中會壓住場景主體。 |
| 字級 | `font-size: clamp(76px, 11vw, 160px)`（1440 寬時 ≈ 158px，約視窗高 17.5%）。 | 下限與 vw 比例取自 `[F]` `clamp(76px,11vw,132px)`；上限 160px 介於 `[F]` 132px 與 `[R]` 240px 之間（`[推導]`）。手機 390 寬時為 76px 以上。 |
| 字重/字距 | weight 600、`letter-spacing:-.02em`、`font-variant-numeric: tabular-nums`。 | `[R]` weight 600；`[F]` 的 `tabular-nums`（`.dg`）與負字距 |
| 字體 | **Quicksand**（600）。 | `[O]` 唯一載入的內文字體；圓潤無襯線接近 `[T]` 的字形。`[F]` 用 Fraunces 襯線、`[R]` 用 monofur 等寬——不採用，因為與動漫風不搭。 |
| 顏色 | `#f5f5f5`（`rgb(245,245,245)`）。 | `[R]` `tailwind.config.js:31` |
| 陰影 | `text-shadow: 0 2px 24px rgba(0,0,0,.45)`，確保在亮場景上可讀。 | `[R]` `.common-clock-background-image: text-shadow 0 0 20px`、`[O]` 標題 `0 1px 10px #000`；數值為兩者之間的選擇 |
| 格式 | 12 小時制 + AM/PM（「8:24 PM」），可切 24H。 | `[T]`；12H/24H 切換 `[R]` |
| 時鐘下方 | 不放任何東西（無問候語、無樣式選擇器、無日期）。 | `[T]`；`[R]` 的常駐樣式選擇器和 `[F]` 的問候語不採用 |

### 3.3 Hotspot 圓環

**沒有任何參考實作此元件。以下由相近元素推導，並以 `[T]` 為準。**

| 項目 | 規格 | 來源 |
|---|---|---|
| 數量 | 3–4 個 | `[T]` |
| 外觀 | 直徑 22px 的空心圓：`border:2px solid rgba(255,255,255,.9)`，中心透明，外圍 `box-shadow:0 0 10px rgba(255,255,255,.6)`。 | 環與白光暈取自 `[E]` `.track-option.targeted { box-shadow:0 0 0 3px white }` 與 `[O]` 圖示 `drop-shadow(0 0 10px rgba(255,255,255,.6))`；22px 近似 `[O]` 的 `sparkle` 圖（22.7px 實測） `[推導]` |
| 閒置動態 | 緩慢呼吸：scale 1→1.15、opacity .9→.6，週期 2.4s ease-in-out、無限；不同 hotspot 錯開相位。 | `[O]` 有 `pulsate-bck` 但 .5s 太急；週期是 `[推導]` |
| hover | `scale(1.1)`、光暈加強；旁邊出現文字標籤膠囊（Fokus 風格：說明點下去會開什麼），標籤 12.5px/600、`rgba(0,0,0,.55)` 底 + `blur(10px)`、圓角 999px、150ms fade。 | hover 縮放 `[O]` `hover:scale-110 transition-all`；標籤概念 `[F]` Room 浮動標籤（`room.js:945-963`）；樣式 `[推導]` |
| 點擊 | 在 hotspot 附近開對應小面板（見 3.5），**不是**全螢幕 Dialog。 | `[O]`/`[F]` popover 做法 |
| 位置 | 以場景座標（百分比，相對場景 `cover` 後的畫布）而非視窗座標固定，才能在不同比例下貼住物件。 | `[F]` 標籤跟隨 3D 物件；`[推導]` |
| 可關閉 | 設定中可「隱藏 hotspot 標籤」。 | `[F]` `tags.visible = S.labels` |

### 3.4 底部列（單一暗色圓角列）

**參考之間不一致**：`[O]` 是 36px 高、6px 圓角、實心 zinc-900 + 亮白邊的「模板」樣式；`[E]` 是 36–42px 高、36px 全圓角膠囊、`rgba(0,0,0,.3)` + 10px 模糊。**目標 `[T]` 是全圓角暗色列。建議：幾何採 `[O]`（單列、置中、底部約 32px、24px 圖示、hover 放大），質感採 `[E]`（玻璃）+ `[F]`（較深的底）。**

| 項目 | 規格 | 來源 |
|---|---|---|
| 位置 | 水平置中；`bottom:32px`（手機 `bottom:16px + safe-area`）。 | `[O]` 實測底邊距 32px；`[E]` `PlayButton` `bottom:16px`；`[F]` `bottom:30px` |
| 尺寸 | 高 48px（`[O]` 36 / `[E]` 42 偏小，因為 Nook 列內有文字曲名，需略高）；寬 `min(720px, 100vw − 32px)`（`[T]` 左中右三段）。 | `[推導]` |
| 結構 | 左：音符圖示 + 曲名/作者兩行（13px/600 與 11px/400 `rgba(255,255,255,.7)`）；中：上一首 / 播放暫停 / 下一首；右：場景縮圖鈕、音量、⋮。 | `[T]` |
| 背景 | `rgba(12,12,16,.62)` + `backdrop-filter: blur(14px)`。 | 玻璃做法 `[E]`（`rgba(0,0,0,.3)+blur(10px)`）、`[F]`（`blur(14px)`、按鈕底 `rgba(8,8,16,.42)`）；為了在亮場景上達到 `[T]` 的「暗色」，不透明度提高到 .62 `[推導]` |
| 邊框 | `1px solid rgba(255,255,255,.10)`。 | `[F]` `--line: rgba(255,255,255,.085)`；`[O]` 用實心亮白邊，太搶眼，不採用 |
| 圓角 | 999px（全圓）。 | `[E]` 36px 在 36–42px 高度下等同全圓；`[T]` |
| 陰影 | `0 8px 30px rgba(0,0,0,.35)`。 | `[F]` `--pop-shadow: 0 24px 60px rgba(0,0,0,.35)` 縮小 `[推導]` |
| 圖示 | 20–24px、色 `#e8eaed`；hover `scale(1.1)` 150ms；激活項目有白色柔光 `drop-shadow(0 0 10px rgba(255,255,255,.6))`。 | `[O]` 24px、`#e8eaed`、`hover:scale-110`、`drop-shadow` |
| 播放鈕 | 40px 白底黑圖示圓鈕（只有這個是實心白，是視覺焦點）。 | `[E]` 白色大圓播放鈕（70px，列內縮小為 40px） |
| 按壓回饋 | `active: scale(.9)`。 | `[E]` `Info.svelte` `button:active{transform:scale(.9)}` |
| 手機 | 寬 `100vw − 32px`；曲名截斷；次要按鈕收進 ⋮。 | `[O]` 手機列 `100vw − 50px`；`[E]` 手機把控制改置中 |

### 3.5 面板（panel）規則

兩類面板，與參考做法一致：

**A. 小 popover（音量/混音、場景、音樂清單、計時器）**

| 項目 | 規格 | 來源 |
|---|---|---|
| 觸發 | 點底列圖示或 hotspot。 | `[O]` |
| 位置 | 在觸發鈕**正上方**置中，間距 8px（`[O]` 為 4px，稍加大）；不遮住底列。 | `[O]` Radix `side=top, align=center, mb-1`；`[F]` `.pop` `bottom:80px` 貼在工具列上 |
| 尺寸 | 寬 288–360px；高依內容，`max-height: calc(100vh − 150px)`，超出捲動。 | `[O]` 288×320；`[F]` `min(460px,100vw−32px)`、`max-height calc(100vh−150px)` |
| 底色 | `rgba(15,15,24,.94)` + `blur(20px)`。 | `[F]` `--pop` / `--blur-pop` |
| 圓角 | 18px。 | `[F]` `--r-pop:18px` |
| 邊框/陰影 | `1px solid rgba(255,255,255,.085)`；`0 24px 60px rgba(0,0,0,.35)`。 | `[F]` |
| 內距 | 16px（內容區塊間距 16px）。 | `[O]` `p-4` |
| 動畫 | 開：150ms，opacity 0→1、`scale .95→1`、`translateY(8px)→0`；關：同值反向。 | `[O]` Radix `animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-2`、`0.15s` |
| 背景遮罩 | **無**（場景保持可見）。 | `[O]` popover 無遮罩 |
| 關閉 | 點外面、Esc、再點觸發鈕。同時只開一個。 | `[O]`/`[M]` `modal.tsx` Esc |

**B. 置中 Dialog（待辦、設定、關於）**

| 項目 | 規格 | 來源 |
|---|---|---|
| 位置 | 視窗正中。 | `[O]`、`[E]` |
| 尺寸 | 待辦/關於 `min(480px, 80vw)`（高隨內容）；設定 `min(800px, 100vw − 32px)`，`max-height: min(647px, 100dvh − 48px)`。 | `[E]` `TaskPanel .panel`、`Settings .settings-container` |
| 底色 | `rgba(0,0,0,.3)` + `blur(10px)` 的玻璃，內容區加 `rgba(255,255,255,.065)` 區塊底。 | `[E]` `--glass-*`；區塊底 `[F]` `--panel-2` |
| 圓角 | 20px。 | `[E]`（`TaskPanel`、`Settings`、`Info` 全部 20px） |
| 陰影 | `0 24px 80px rgba(0,0,0,.31)`。 | `[E]` `#00000050` |
| 內距 | `34px 28px 28px`（有關閉鈕時上緣加大）。 | `[E]` `TaskPanel` |
| 遮罩 | `rgba(0,0,0,.38)`（`#00000060`）。 **參考不一致**：`[O]` 80%（太重，場景變近黑）、`[M]` 65%、`[E]` focus modal 22%（`#00000038`）、`[E]` settings 38%。選 38%——場景仍能看到但焦點明確。 | `[E]` `Settings::backdrop` |
| 動畫 | 200ms ease-out，`translateY(-10%)→0` + opacity。 | `[E]` `@keyframes show`（`Settings/index.svelte:231`） |
| 關閉 | 點遮罩、Esc、右上 × 24px。 | `[E]` `on:click|self`；`[M]` Esc |

**面板內元件**（取 `[E]` 與 `[F]`）：主要動作鈕為白底黑字膠囊（`border-radius:999px; padding:8px 13px; font-size:12px; font-weight:700`，`[E]` `TimerView .primary`）；次要鈕底 `rgba(16,16,16,.55)`；分段選擇器為 pill tabs（底 `rgba(255,255,255,.1)`、選中 `rgba(255,255,255,.16)`，`[E]` `Info.svelte`）；滑桿軌道 5px `#00000070`、thumb 13px 白圓 + `box-shadow 1px 2px 4px 2px #00000060`（`[E]` `styles.css`）。

### 3.6 色票與字體總表

| 角色 | 值 | 來源 |
|---|---|---|
| 主文字 | `#f5f5f5` | `[R]` |
| 次文字 | `rgba(255,255,255,.7)` | `[F]` `--ink-2` |
| 三級文字 | `rgba(255,255,255,.42)` | `[F]` `--ink-3` |
| 玻璃底（列） | `rgba(12,12,16,.62)` | 推導，見 3.4 |
| 玻璃底（popover） | `rgba(15,15,24,.94)` | `[F]` |
| 玻璃底（dialog） | `rgba(0,0,0,.3)` | `[E]` |
| 區塊底 | `rgba(255,255,255,.065)` | `[F]` |
| 細線 | `rgba(255,255,255,.085)` | `[F]` |
| 遮罩 | `rgba(0,0,0,.38)` | `[E]` |
| 強調（極少用，播放中指示） | 單一暖色，沿用場景色，預設 `#c2593b` | `[F]` `--accent` |
| 字體 | Quicksand（UI 與時鐘） | `[O]` |
| 字級 | 時鐘 clamp(76,11vw,160)；列內曲名 13px/600；副字 11–12px；面板標題 17px/600（`[E]` `TaskPanel h2`）；標籤 12px | `[E]`、`[F]`、`[O]` |
| 動效時長 | popover 150ms；dialog 200ms ease-out；場景 1000ms ease-in-out；hover 150ms；背景圖切換 300–600ms | `[O]`、`[E]`、`[F]` |

### 3.7 閒置自動隱藏

| 項目 | 規格 | 來源 |
|---|---|---|
| 閒置時間 | 20 秒無操作 → 底列、hotspot 標籤淡出到 `opacity:0`、`pointer-events:none`；時鐘保留並降到 `opacity:.75`。 | `[R]` `screenSaverHandler.set(20*1000)`、`opacity-75`、`.fade{transition:opacity .3s linear}` |
| 喚醒 | **mousemove / touchstart / keydown / click 都喚醒**（`[R]` 只綁 click，是 bug，不跟）。淡入 300ms。 | `[R]` 缺陷修正 |
| 有面板開著 | 不進入閒置。 | `[推導]` |
| Zen | 提供一鍵「隱藏全部 UI」（連時鐘也隱藏，只留右下一顆 28px 小鈕）。 | `[E]` Zen 模式（`ui-lofi-engine-zen.png`） |

### 3.8 鍵盤快捷鍵

| 鍵 | 動作 | 來源 |
|---|---|---|
| Space | 播放/暫停 | `[E]` |
| Esc | 關閉最上層面板；無面板時切換 Zen | `[E]`（Info 用 Esc）、`[M]` |
| ← / → | 上/下一個場景 | `[E]`（換背景）、`[R]`（換樣式） |
| `?` | 顯示快捷鍵說明（置中 dialog） | `[R]` |
| J | 開/關設定 | `[E]` |
| Shift + 字母 | 開特定面板（Shift+P 計時器、Shift+T 待辦…） | `[M]` `menu.tsx:105-117` |

### 3.9 手機（390×844）

| 項目 | 規格 | 來源 |
|---|---|---|
| 場景 | 置中裁切；不顯示 hotspot 標籤，只顯示圓環。 | `[O]`、`[E]` |
| 時鐘 | `clamp` 下限 76px，**確保整組時間都在畫面內**（不要重蹈 `[R]` 手機裁切的瑕疵）。 | `[R]` 手機瑕疵反例 |
| 底列 | 寬 `100vw − 32px`、`bottom:16px + env(safe-area-inset-bottom)`；曲名省略；次要控制進 ⋮。 | `[O]`（列寬 `100vw−50px`）、`[E]`（`bottom:7px`） |
| popover | 寬 `100vw − 32px`，仍貼在底列上方。 | `[O]` mobile-music（288px，貼列） |
| dialog | 寬 `90vw`；高 `max-height: 100dvh − 48px`。 | `[E]` `Info` 手機 `90vw`、Settings `100dvh−48px` |
| 備選 | 若面板內容多，改為底部抽屜（`border-radius:22px 22px 0 0`、`height:min(560px,86dvh)`，≥700px 才變置中）。 | `[blanket-web]` `layout.css` |

### 3.10 明確「不要做」的清單（避免再次泛用/AI 感）

- 不要在預設畫面放任何卡片、側欄、標題列、歡迎文字（`[R]`、`[O]`、`[E]` 都沒有；只有儀表板型反例才有）。
- 不要用直角 + 粗邊框 + 偏移硬陰影（darshak、pomorodo、blanket-web、moodist 的風格）。
- 不要用實心 zinc-900 + 亮白邊框的 shadcn 預設列（`[O]` 的缺點）。
- 不要把 overlay 做成 80% 黑（`[O]` 的缺點）。
- 不要預設彈出引導 sheet（`[F]`、`[E]` 的缺點）。
- 不要讓時鐘下方常駐設定控件（`[R]` 的缺點）。
- 不要自己發明 Orion/lofi-engine/Fokus 之外的面板視覺語言；所有面板共用同一組玻璃 token。

---

## 4. 截圖清單（`/Users/yuhuan/Documents/YZU/Study/nook/docs/research/shots/`）

本次研究新增（皆已開啟檢視）：

- Orion：`ui-orion-default.png`、`ui-orion-music.png`、`ui-orion-scene.png`、`ui-orion-todo.png`、`ui-orion-pomodoro.png`、`ui-orion-info.png`、`ui-orion-mobile.png`、`ui-orion-mobile-music.png`
- lofi-engine：`ui-lofi-engine-main.png`、`-wheel.png`、`-hover.png`、`-focus.png`、`-tasks.png`、`-settings.png`、`-zen.png`、`-mobile.png`、`-mobile-info.png`
- RelaxingClock：`ui-relaxingclock-default.png`、`-style3.png`、`-style5.png`、`-screensaver.png`、`-scroll1.png`、`-shortcuts.png`、`-mobile.png`
- moodist：`ui-moodist-default.png`、`-scrolled.png`、`-menu.png`、`-pomodoro.png`、`-mobile.png`
- Fokus：`ui-fokus-default.png`、`-main.png`、`-music.png`、`-ambientmode.png`、`-focusmode.png`、`-roommode.png`、`-mobile.png`
- darshak：`ui-lofistudyroom-default.png`、`-mobile.png`
- weinisi：`ui-pomodorostudy-default.png`、`-mobile.png`
- blanket-web：`ui-blanket-default.png`、`-mobile.png`

（資料夾內另有之前工作留下的 `scene-*.png`，不屬本次。）

## 5. 研究限制

- Orion 沒有原始碼，數值來自 computed style 與 bundle；「日夜切換按鈕的實際邏輯」是由 bundle 元件 `KC` 讀出（`isNight`/`isRain` 控制 4 支影片 opacity）。
- lofi.co 本站與其 Discord activity 未直接測量；頂部時鐘位置、hotspot 外觀等僅來自站長貼的目標描述。
- RelaxingClock 無授權，只作為行為與數值的學習來源，Nook 不可複製其程式、字型檔（monofur 等）或等高線 SVG。
- 場景素材（Orion CDN 影片、Fokus 的 Lofi Girl 串流、lofi-engine 背景）皆有版權，不可使用。
