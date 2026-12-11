# Nook 商業級 Focus App 視覺與互動研究（Flocus 為主）

> 文中的截圖與素材圖檔太大，不放在 repo：保存在 `Study/reference/nook-research/docs/research/`（同樣的相對路徑）。

研究日期：2026-12-02。方法：Playwright + 系統 Chrome（1440×900 與 390×844），`getComputedStyle` 實測、讀 Flocus 公開的 `main.css` / `main.js`（`https://app.flocus.com/main.c8940480.css`、`main.0c0456f6.js`）取得 token、keyframes 與行為參數。截圖全部在 `/Users/yuhuan/Documents/YZU/Study/nook/docs/research/shots/pro-*.png`。

標記：`[實測]` = `getComputedStyle` 量到；`[原始碼]` = 讀 CSS/JS 得到；`[目視]` = 看截圖；`[推導]` = 我的推論。

## 0. 可及性與限制（先講清楚）

| 產品 | 能到哪 | 到不了的 |
|---|---|---|
| **Flocus** | 「Stay logged out」後完整可用：Home/Focus/Ambient 三模式、計時器（含完成）、任務、音景面板、設定抽屜（主題/時鐘/計時器/統計/語錄/Extras）、手機版 | 標 PLUS 的功能不能開：**Clear mode、Task ETA（「Done by 8:35 PM」）、翻頁計時器（計時器的 Flip Clock 樣式）、多數場景主題、完整統計**。這些我改用讀原始碼確認行為與參數，沒有親眼看到動畫 |
| **LifeAt** | 只有行銷首頁；`/desktop/main` 直接是「Create a LifeAt account」註冊牆，**沒有訪客路徑**（我沒有建帳號） | 整個 app。只能從首頁 demo 影片的靜態畫面看到 UI 外觀 |
| **lofi.town** | 行銷首頁（`www.lofi.town`）；`app.lofi.town` 要註冊 | 遊戲本體 |
| **StudyStream** | 行銷首頁 + `app.studystream.live` 的房間列表首頁（有 Login/Create account） | Focus room 本體是即時真人視訊，**我刻意沒有進入**（會拍到陌生人鏡頭，且需帳號才能完整使用） |

`pro-flocus-theme-cotton-candy-sky.png`、`pro-flocus-theme-superbloom.png` 拍到的是 Plus 付費牆 modal，不是主題本身（保留當「付費牆長什麼樣」的證據）。

---

## 1. Flocus（`app.flocus.com`）

### 1.1 截圖清單與我實際看到的內容

| 檔案 | 我看到什麼 |
|---|---|
| `pro-flocus-login.png` | 全螢幕「Thermal」漸層（左上近黑 → 中段飽和紫 → 右下珊瑚橘到米色），上有細顆粒。中央 590×522 的深紫黑半透明圓角卡：「Your dashboard is ready ✨」、白底 Google 鈕、`OR` 分隔線、描邊 email 鈕、底線文字連結「Stay logged out →」。卡後面的元素被模糊。左上白色 logo，右上模糊的語錄，右下模糊的控制列 |
| `pro-flocus-dashboard.png` / `pro-flocus-home.png` | **預設畫面**：同一張漸層全幅；左上 `flocus` 字標（白、粗體圓潤無襯線）；右上語錄（右對齊，白字 24px，會換行）；**正中央**小問候語（「Ready when you are, Flocus User」）+ 巨大白色粗體時間「9:32」；左下三顆 36px 圓角方鈕（任務、音樂、記事本）；右下一組「模式切換膠囊」（雲=Ambient / 房子=Home / 燈泡=Focus），選中的是紫色圓球，另有設定與全螢幕鈕，鈕下方有一行小字標籤（「Home」）。首次進入有兩個教學泡泡（Spotify、Go to Timer）可「Skip for now / Okay, got it!」 |
| `pro-flocus-hover-mode.png` / `pro-flocus-hover-tasks.png` | hover 模式鈕：下方浮出白色 14px/600 的說明文字（「Home」）；hover 任務鈕：整顆鈕填滿 `#7432FF` 紫 |
| `pro-flocus-focus.png` | **Focus 模式**：語錄換新；中央出現「What do you want to focus on?」（28px/600）、三個文字分頁 `FOCUS / SHORT BREAK / LONG BREAK`（選中白、其餘淡紫）、四顆點（番茄進度）、**25:00** 巨大計時、三顆 52×52 圓角鈕（播放 / 重設 / 子母畫面 PiP）。右下多一顆「🔥 0」連續天數鈕 |
| `pro-flocus-focus-flip-idle.png` / `pro-flocus-focus-running.png` / `pro-flocus-focus-running-idle.png` | 我把 Focus 設成 1 分鐘來跑完整流程。跑起來時播放鈕變暫停，**整組內容沒有位移**；8 秒不動滑鼠後畫面與 UI 完全不變（**沒有閒置自動隱藏**），🔥 變成 1 |
| `pro-flocus-focus-done-a.png` / `pro-flocus-focus-done-b.png` | **完成瞬間**：自動切到 SHORT BREAK（4:58 倒數），按鈕列多了「跳過」，下方出現「END SESSION」小膠囊，再往下一顆圓角膠囊「✓ +1 min focused」（紫色勾勾圓、紫色數字），其下灰字「Your session keeps going until you're finished.」；右上彈出「Register or log in to save your progress.」深色小卡。（Confetti 在截圖時機已過，從原始碼確認參數，見 1.5） |
| `pro-flocus-ambient-a.png` / `-b.png` | **Ambient 模式**：換成另一張主題——**暗化的手繪森林**；時間縮成右上角一張 236×231 的半透明玻璃小卡（`FOCUS` / 68px 細體 `25:00` / 播放鈕）。底部控制列仍在但整體融入畫面。兩張相隔 6 秒完全相同（無閒置淡出） |
| `pro-flocus-tasks-open.png` / `pro-flocus-tasks-added.png` | 任務面板：左下角往上展開，500×416 深藍黑圓角卡，標題 `Tasks` + 紫色小圖示，三列輸入框（`Type your priority`，左側 20px 方形勾選框），底下 `+ Add Task` 全寬鈕與一行淡色 Plus 推銷（`⚡ PLUS` 徽章）。打字後文字直接在列裡。面板打開時背景時間被推到偏上（問候語變成「Hi Flocus User. Wrapping up or just getting started?」） |
| `pro-flocus-sounds-open.png` / `pro-flocus-sounds-rain-on.png` | 音景面板：900×600 大卡（左 48px，貼著下方按鈕列上緣），頂部 `Sounds / My Music / Playlist Library` 大字分頁（選中白、其餘灰 `#5a5a5a`，20px/700），右側播放+重設鈕與分類下拉；內容是 5 欄 emoji 方格（emoji 30px + 小字名稱），免費的亮、Plus 的變暗並帶紫色 `PLUS` 角標。**面板半透明 0.95，能隱約看到背後的時鐘** |
| `pro-flocus-settings-themes.png` | **設定抽屜**：從右側滑入，934px 寬、全高；左 232px 是導覽欄（`#080810`）：Themes / Clock / Focus Timer / Stats / Quotes / Extras / Rooms(NEW) / Share(NEW) / Account / Support / What's New，選中項是 `#17162B` 底的圓角；紫色線性 icon。右側純黑內容區：標題 `Themes`、副標、三段切換 `Home/Focus/Ambient`（每個模式獨立選主題）、606×242 的預覽卡（內含迷你時鐘 + 主題名膠囊）、`Custom Background ⚡PLUS` 折疊卡、`Theme Library` 分類 chips（All/Gradients & Colors/Abstract/Scenic…）、縮圖格（170×99，選中 3px 白框）。左邊露出的場景被黑幕壓暗 |
| `pro-flocus-settings-clock.png` | 時鐘設定：12/24 小時（縮圖預覽卡）、Small/Regular/Huge 尺寸（預覽卡內的 `2:24` 真的是三種大小）、`Use flip clock` 與 `Show clock seconds ⚡PLUS` 開關 |
| `pro-flocus-settings-focus-timer.png` / `pro-flocus-settings-timer-edit.png` | 計時器：Timer mode 下拉（Pomodoro）、`Use Task ETA Mode timer ⚡PLUS` 開關、三個數字輸入（Focus 25 / Short 5 / Long 10 mins，下面已改成 1 的樣子，輸入框焦點是紫色外框）、Timer Style 預覽卡（Default / Flip Clock / Progress Bar / 圓環 / 點陣 / 圓餅）——每種樣式是一張帶真實預覽的卡片 |
| `pro-flocus-settings-stats.png` | 統計：時間範圍膠囊（Today…All Time）、6 張**飽和漸層**統計卡（橘紅、黃橘、紫、綠、藍、粉紅，各帶線性 icon）、Focus Calendar（GitHub 式熱度圖，未解鎖時被模糊 + 置中紫色解鎖鈕）、Focus Trend |
| `pro-flocus-settings-extras.png` | Extras：顯示名稱輸入、Performance & display（`Disable animated themes`、`Clear mode ⚡PLUS`、`Prevent sleep ⚡PLUS`）、預設設定分頁 |
| `pro-flocus-settings-quotes.png` | 語錄設定（同樣的卡片 + 開關版型） |
| `pro-flocus-home-flipclock.png` | 開啟 flip clock 後的 Home：整張背景變**純黑**（那次點擊誤選到黑色系主題；也順便證明按鈕色會跟主題走，這時按鈕變灰），兩張 225×196 的 `#121212` 圓角卡，粗體 `09` `39`，中線一條細線；上方問候語「Late one, Flocus User?」 |
| `pro-flocus-theme-lofi-clouds.png` | 免費「Lofi Clouds」（粉紫雲海 + 星點）。時間白字，背景是明亮粉紫，但依然清楚——overlay 0.15 + 超粗字重 + 112px |
| `pro-flocus-theme-morning-sakura.png` | 免費「Morning Sakura」（動漫櫻花街景，非常繁雜）。**整張被明顯壓暗/去飽和**（overlay 0.5），時間與問候語仍然乾淨，沒有任何陰影或底框 |
| `pro-flocus-theme-winter-cabin.png` | 免費「Winter Cabin」（夜間雪屋，暖色窗光）。overlay 0.2；時鐘位在小屋屋頂邊，白字仍可讀（原圖本身夠暗） |
| `pro-flocus-theme-minimalist-desert.png` | 免費「Minimalist Desert」（霧中沙丘，低對比）。時間白字在粉褐色上依然可讀，是最危險的亮底案例，靠字重與尺寸撐住 |
| `pro-flocus-mobile-home.png` / `-mobile-focus.png` / `-mobile-tasks.png` / `-mobile-settings.png` | 手機：logo 與語錄**置中**疊在頂部；問候語 + 時間（48.75px）垂直置中；**全部控制收成底部單列**（任務/音樂/記事本 + 模式膠囊 + 設定，間距 8px，底部約 60px），模式標籤在列下方；任務面板變 350 寬卡片、貼在底列上方；設定抽屜變全螢幕，導覽收成左側 `>>` 窄條 |

### 1.2 排版與色彩（實測）

| 元素 | 值 | 來源 |
|---|---|---|
| 時鐘字體 | **`Degular Clock`**（可變字體，wght 100–1000，自家打包 woff2；商業字體 Degular 的變體） | `[原始碼]` `@font-face` |
| 時鐘（Home，1440×900） | `112px / 700`，`line-height:140px`，`letter-spacing:normal`，`font-variant-numeric: tabular-nums`，白 `#fff`，**無 text-shadow** | `[實測]` |
| 時鐘尺寸隨視窗 | 1920×1080、1440×900、1024×768 **全部都是 112px**（固定，不是 vw）；手機 390 寬時 48.75px。設定可選 Small/Regular/Huge | `[實測]` |
| AM/PM | `56px / 700`（時鐘的一半），帶 `0 1px 12px rgba(0,0,0,.35)` 陰影（只有預覽卡的 AM/PM 與迷你時鐘有，主時鐘沒有） | `[實測]` |
| 時鐘（Ambient 小卡） | `68px / 400`、`letter-spacing:-1.36px`（= -0.02em）——**同一個可變字體，只改字重，從 700 變 400，馬上有層次** | `[實測]` |
| 問候語 | `Degular 30px / 550`，白，單行（或 2 行），在時鐘正上方約 21px | `[實測]` |
| 語錄 | `Degular 24px / 600`，`line-height:26.4px`（1.1），右對齊，右上 `top:48 right:48`（距右 48px） | `[實測]` |
| Focus 標題 | `Degular 28px / 600`（「What do you want to focus on?」） | `[實測]` |
| 計時分頁 | `Degular 20px / 550`，**全大寫**（`FOCUS`），未選中淡紫、選中白 | `[實測]` |
| UI 內文字體 | **Inter**（400/500/600/700），任務輸入 14px/400、列 16px/500、鈕 16px/600 `letter-spacing:-0.6px`（-0.0375em，偏緊）、導覽 14px/500、設定面板標題 16/700 | `[實測]` |
| 面板大分頁 | `Inter 20px / 700`、`letter-spacing:-0.8px`；選中 `#fff`、其餘 `rgb(90,90,90)`，`color .15s ease-in-out` | `[實測]` |
| 主色 | **`#7432FF`**（`--fl-color-purple-500`）、`#6C37ED`（600）、`#BCA0FF`（300，淺紫文字/勾勾）、`#5517D9`（700）、`#270e5c`（900） | `[原始碼]` |
| 中性色 | 面板 `rgba(17,24,39,.95)`（Tailwind gray-900 .95）、邊 `rgba(55,65,81,.5)`、導覽欄 `#080810`、內容底 `#000`、輸入框 `#17181C`/邊 `#242628`、禁用文字 `#5a5a5a` | `[實測]` |
| 徽章 | `PLUS`：`rgba(124,58,237,.3)` 底 + `#C4B5FD` 字，11px/700，圓角 6.25px | `[原始碼]` |

### 1.3 表面（surface）與玻璃（實測）

| 元件 | background | backdrop-filter | border | radius | shadow | 尺寸/位置 |
|---|---|---|---|---|---|---|
| **dash 按鈕**（任務/音樂/記事本/設定/全螢幕/🔥） | `rgba(21,18,47,.35)`（變數 `--fl-dashBtnBg-color`，**每個主題會換色**） | **none**（沒有模糊！只靠 35% 深色底） | `1px solid transparent` | **12px** | none | 36×36，左下/右下，間距 8px，距畫面邊 **48px** |
| dash 按鈕 hover/active | `#7432FF`（`--fl-flip-bg-color` 預設），icon 變白 | — | `1px solid #7432FF` | 12 | none | `transition: all 175ms ease-in-out`；icon 18px |
| **模式膠囊 `.dash-mode`** | `rgba(21,18,47,.35)` | none | 1px | 12 | none | 104×36（3 格 × 34px）；選中指示是 **`::after` 圓球，直徑 = 軌道高度 × 1.1（≈40px）**，漸層 `gradientBottom`（紫 `#6C37ED`），用 `translate` 滑動，`175ms ease-in-out`；按下 `scale(1.15)`；下方 14px/600 標籤（`color .375s ease-in-out`，`opacity .15s linear`） |
| **計時控制鈕**（播放/重設/PiP） | `rgba(21,18,47,.35)` | **blur(10px)** | 1px transparent | 12 | none | 52×52，間距 12px；icon 24px |
| **Ambient 計時小卡** | `rgba(0,0,0,.3)` | **blur(7px)** | 0 | **18px** | none | 236×231，`top:48px; right:48px`；淡入 `2s .5s both` |
| **任務面板** | `rgba(17,24,39,.95)` | blur(4px) | `1px solid rgba(55,65,81,.5)` | **16px** | none | 500×416，`left:29px`，底部貼在按鈕列上方；過場 `transform .15s ease-in-out` |
| 任務列 | `rgba(255,255,255,.04)` | — | `1px solid rgba(55,65,81,.5)` | **11px** | `0 1px 2px rgba(0,0,0,.1)` | 474×50，列間 9px；勾選框 20×20、radius 4px、邊 `#8a8f9e` |
| **音景面板** | `rgba(17,24,39,.95)` | none | `1px solid #374151` | **16px** | none | 900×600，`left:48px`；`transform .15s` |
| 設定抽屜 | 導覽 `#080810`、內容 `#000` | none | — | 0（貼右邊全高） | — | 934×900，Bootstrap offcanvas；backdrop `rgb(0,0,0)` 於 `--bs-backdrop-opacity:.5`；`opacity .15s linear` |
| 設定內卡片 | `#0a0a0a` 級（近黑）+ 1px 灰邊 | — | 1px | ~10px | none | 606 寬；內距約 28px |
| 設定導覽選中 | `rgb(23,22,43)`（`#17162B`） | — | — | 6px | — | 200×36，14px/500 |
| 主題模式切換 | 容器 `#17181C` + 邊 `#242628`，選中鈕 `#7432FF` | — | 1px | 容器 12 / 鈕 8 | — | 254×42，鈕 75×32 |
| 主題縮圖 | — | — | 選中 `3px solid #fff` | 12 | — | 170×99（16:9），選中 icon 縮放 `175ms` |
| 完成膠囊 `session-moment-pill` | `--dashBtnBg` | **blur(20px)** | `1px solid rgba(124,58,237,.3)` | pill | — | `bottom` 空間 token；勾勾圓 32px，`rgba(124,58,237,.3)` 底 + `#BCA0FF` |

重點：**Flocus 的「玻璃」其實很克制**——常駐控制鈕只用 35% 的深色（略偏紫的 `21,18,47`）底、**不模糊**；只有「有內容要讀的區塊」（Ambient 小卡 7px、計時鈕 10px、完成膠囊 20px）才加 blur。面板則直接用 95% 不透明的深藍黑，**不是玻璃**。

### 1.4 版面位置（1440×900）

| 元素 | 位置 | 占比 |
|---|---|---|
| logo | `left:48 top:48`，120×35 | 3.3% / 5.3% |
| 語錄 | `right:48 top:48`，寬約 350，右對齊 | — |
| 時鐘區塊（hero） | y=360–521（問候語 + 時間）；時鐘盒 y=381 h=140，**垂直中心 ≈ 49%**，水平置中 | 正中央，不是頂部 |
| 底部列 | `bottom:40`（y=824–860，離底 40px），左右各 48px | 左下 3 鈕、右下（🔥 + 模式膠囊 + 設定 + 全螢幕） |
| Focus 模式 hero | y=265–598，中心 ≈ 48% | 更高一點（內容更多）|
| 1920×1080 | 時鐘中心 ≈ 49%（`y=462,h=140`），其餘貼邊值不變 | — |

### 1.5 動效（`@keyframes` 與 transition，`[原始碼]`/`[實測]`）

| 項目 | 值 |
|---|---|
| 進場 | 時鐘、問候語、語錄、Ambient 卡皆 `animate__fadeIn`：`animation: fadeIn 2s .5s both`（**2 秒淡入，延遲 0.5s**） |
| 模式切換內容 | `.fade` class：`transition: opacity .15s linear`（內容快速交叉淡化） |
| 背景切換 | `#bg-image { transition: opacity/… .375s ease-in-out }`；overlay `::after` 變 opacity 用 `100ms ease-in-out` |
| dash 按鈕 | `all 175ms ease-in-out`（顏色、背景） |
| 面板開關 | `transform .15s ease-in-out`（滑/縮） |
| 任務列 | `transform .25s`、`.15s linear` |
| 輸入框底線 | `border-bottom-color .25s ease-in-out` |
| **完成「+N min focused」膠囊** | `session-moment-in 550ms cubic-bezier(0.2, 1.4, 0.4, 1) both`（從 `translateY(18px) scale(.94)` **彈性超衝**到定位）；離場 `session-moment-out 300ms ease`（`translateY(8px)` + 淡出）；停留 2.5 秒（長休息 6 秒） |
| **Confetti**（`canvas-confetti`） | 完成時 `particleCount:130, spread:80, startVelocity:38, ticks:150, zIndex:2000`，來源是時鐘下方 40px 高的矩形；特殊里程碑再補一發 `particleCount:90, spread:110, startVelocity:45`（延遲 900ms，金色調色盤）；「+N min」膠囊上再放一小發 `particleCount:40, spread:60, startVelocity:25`；**尊重 `prefers-reduced-motion`**（程式碼有檢查） |
| 其他 keyframes | `review-rise`（`translateY(14px)→0` 淡入）、`review-land`（`scale(1.13)→1`，「落地」感）、`review-burst`（粒子飛散）、`review-shimmer`（骨架光澤掃過）、`flipTop/flipBottom`（`rotateX` 0↔±90°，翻頁時鐘）、`dotPulse`（`opacity .16↔.7`）、`blinker`（`opacity .3`）、`fadeInOutPulse`（`.5↔1`） |
| Clear mode（Plus） | `body[data-clear-mode=on] #top, … .dash-button, … #bottom-right { transition: all 300ms ease; opacity: .1 }`；`body:hover` 時回到 `opacity:1`（即**滑鼠離開瀏覽器視窗**才隱藏，不是閒置計時；說明文字：「Hide extra UI elements when your mouse is not over the browser window. May not work on tablets.」）。只動 UI，不動時鐘 |

### 1.6 背景與可讀性處理（核心）

- 背景 = `<div id="bg-wrapper">`（`position:fixed; inset:0; z-index:-1`）內放一張 `<img id="bg-image" object-fit:cover>`（也可能是 `<video>` / `<canvas>`（WebGL 動態主題，有 simplex noise shader）/ YouTube iframe，用 `data-theme-type` 切換）。
- **每個主題帶一個 `--opac` 數值，疊一層純黑**：`#bg-wrapper::after { background: rgba(0,0,0,var(--opac)); }`。實測：Thermal 漸層 **0.15**、Lofi Clouds **0.15**、Winter Cabin **0.20**、Morning Sakura **0.50**。**也就是「依圖的亮度/繁雜程度，逐張手調暗度」**，而不是全站一個固定值。
- 文字**完全不用 text-shadow、不用底框**（主時鐘、問候語、語錄都是 `text-shadow:none`）。靠：① 逐圖 overlay；② 超粗字重（700）+ 超大字（112px）；③ 白字；④ 控制鈕有 35% 深色底。
- 圖片本身顆粒：預設 Thermal 圖有細顆粒（目視），讓漸層不死板。

### 1.7 互動筆記

- **三種模式各自獨立選主題**（Home / Focus / Ambient），切模式 = 切整個氛圍：Home=漸層、Focus=（預設同樣漸層，可換）、Ambient=暗化森林 + 時間縮到角落。這是「用場景切換做模式」而非換 UI。
- 計時完成**自動接續下一段**（Focus → Short Break），**不彈 modal**；用「+1 min focused」膠囊 + confetti 當獎勵，並寫「Your session keeps going until you're finished.」。20 分鐘無操作自動結束 session（原始碼字串：「ends on its own after 20 idle minutes」）。
- 面板同時只開一個（開任務時音樂面板關閉）；Esc 關閉；選中的 dash 按鈕保持紫色填滿＝「面板開著」的唯一指示。
- 每個設定是**帶縮圖的卡片**（時鐘格式、尺寸、計時器樣式、主題）：「選項即預覽」，不用讀文字。
- Plus 推銷方式：灰階 + 紫 `PLUS` 角標，點了跳 modal；平時不打擾。（Nook 無付費，不採用，但「鎖定項目變暗」可借來表示「未解鎖/不可用」。）
- 快捷鍵：原始碼只有任務輸入的鍵（Enter 新增等）與按鈕鍵盤焦點處理；**沒有全域快捷鍵**。
- 「Task ETA」：計時器的 ETA 模式 + 任務 popup 內以 `toLocaleTimeString([], {hour:'numeric', minute:'2-digit', hourCycle})` 渲染 **「Done by <strong>8:35 PM</strong>」**（總時長寫 `45 minutes` 或 `1h15m`）。是 Plus 功能，我沒親眼看到畫面，格式從原始碼確認。

---

## 2. LifeAt（`lifeat.io`）

| 檔案 | 我看到什麼 |
|---|---|
| `pro-lifeat-landing.png` | 米白 `#f9f7f6` 底的 SaaS 行銷頁：頂部導覽（Features / Use cases / Blog，右側 Download / Login / 藍色 pill `Signup`），超大深灰標題「Digital space to get more done」（字體是圓潤幾何 sans，約 64px/500），副標灰色，藍色 pill `🧠 Start focusing`，「Loved by 10,000,000+ users」，下方是 macOS 視窗框的 demo 影片（湖面雪山照）。右下 cookie 小卡 |
| `pro-lifeat-app.png` | 點「Start focusing」→ `/desktop/main` → **註冊牆**：白底、置中 320px 表單、黑底 logo 方塊、`Sign up with Google`、Name/Email/Password、藍色 `Continue`。**沒有訪客模式** |
| `pro-lifeat-demo-0..3.png` | demo 影片在 headless 無法播放，只能看到海報畫面（Mount Rainier 倒影湖面）。可辨識的 app UI：**左側垂直 icon 欄**（Spaces / Sounds / Cal / Timer / Tasks / Notes / Media，每顆 icon 下有 8–9px 小標籤，一個白色半透明長條圓角容器）、左上小膠囊（Focus ▾ + 🔥9）、右上兩組小控制條（房間/邀請、音量/全螢幕/頭像） |

**好的地方**：真實風景照（非插畫）直接當工作空間背景；左側垂直工具欄把 6–7 個功能一次擺出，icon + 文字標籤，新手不用猜。
**不好的地方**（`[推導]`，來自行銷截圖）：控制項密度高且字小（8–9px 標籤），畫面「像生產力軟體」不像氛圍空間；註冊牆擋在最前面，完全無法先體驗；整體視覺語言是 SaaS（白底藍鈕），與沉浸感衝突。

## 3. lofi.town（`lofi.town`）

| 檔案 | 我看到什麼 |
|---|---|
| `pro-lofitown-landing.png` | 全頁黃綠 `rgb(220,229,151)`（`#DCE597`）底；置中像素字 logo（兔子 + `lofi town`）；白色粗圓角邊框的遊戲預覽影片（兔子/動物角色在咖啡街區，像素風）；像素字標語「a cozy game where you study, focus, and hang out with friends.」；**深可可棕 `rgb(126,101,91)`（`#7E655B`）圓角按鈕「start focusing free」**；小字「Free to start. No download. Runs in your browser.」；頭像疊疊 + 「2,817 people focusing right now」。左下白色圓角音樂小卡（專輯圖 + `Louv – Waiting For You` + 靜音/關閉），右上像素 icon 導覽 |
| `pro-lofitown-scroll1.png` / `-scroll2.png` | 往下：奶油色 `#F7F2E7` 底的三張評論卡（白底、`#7E655B` 實心粗框、**硬偏移陰影** 右下 8px）、浮動導覽變成黃綠膠囊 + `start free`；「tools for deep focus」區有一張產品模擬卡：像素 `25:00`、4 顆進度點、三個待辦（勾選框 + 刪除線） |

實測：字體全站 **Monogram**（像素等寬）；h1 `30px/400`；CTA `24px`、`letter-spacing:.6px`、`border-radius:16px`、`bg #7E655B`、白字、`transition: background-color .3s cubic-bezier(.4,0,.2,1), transform .3s …`；音樂卡 `bg #fff`、`border-radius:16px`（rounded-2xl）、內距 12px；文字色 = 按鈕色（同一個可可棕）。

**好的地方**：**整個視覺語言完全一致**——一個字體、一個棕色當字色/按鈕色/邊框色/陰影色、黃綠與奶油底、像素角色；沒有一個元素「來自別的產品」。留住人的是這種「世界觀」，不是功能。
**不好的地方**：app 本體要註冊；行銷頁的「硬偏移陰影 + 粗框」風格是它自己的語言，**Nook 不能抄**（我們的 ui-study §3.10 已明確排除）。

## 4. StudyStream（`studystream.live`）

| 檔案 | 我看到什麼 |
|---|---|
| `pro-studystream-landing.png` | 白底行銷頁，Poppins 粗黑標題「Working towards your dreams is hard. Not reaching them is harder.」，黑色 pill CTA `SEE OTHERS LIVE`，左右兩側散佈圓角真人視訊縮圖（含名字小膠囊），下方露出 macOS 視窗框的 app 預覽（雨窗書架的場景）與手機訊息畫面；`18 248 ONLINE NOW` 綠點徽章。這張圖裡的人像是對方網站公開行銷素材 |
| `pro-studystream-app.png` | 登入前的 app 首頁：左側 200px 導覽（Home 選中，其餘 FocusBuddies/Conversations/Groups/Leaderboards 淡色）、底部「0 day streak」火焰卡 + Light mode 開關；主區 3 張房間卡（Focus Room 1 `973 online`、Room 2 `104 online`、"Do Anything" Room）各帶淡藍/淡綠/淡粉粗外框 + 藍色 `Join` 鈕。是**標準白底 SaaS 後台**，沒有沉浸感 |

結論：StudyStream 的賣點是「真人視訊同在」，UI 本身不是學習對象；其房間內 UI 因隱私與帳號限制未研究。對 Nook 唯一可借的是「streak 火焰卡」「線上人數徽章」的資訊呈現概念（Nook 無社群，可略）。

---

## 5. Flocus 為什麼好看（具體、可量測）

1. **只有一個焦點，且是字**：整個畫面最大的東西是 112px/700 的時間，其餘最大字級是 30px（問候語）——**字級比 3.7:1**，層級一眼可辨。其他元素全部縮到 36px 方鈕的尺度。
2. **字體有性格且全站只有兩個**：時鐘/問候/語錄/標題 = 一個粗體幾何 grotesque（Degular，700/600/550），UI 內文 = Inter。**時鐘用可變字體，同一字體在 Ambient 降到 weight 400/68px**，層次靠字重而非換字體。
3. **字重取代陰影**：`text-shadow: none`。可讀性來自 ① 700 字重（筆畫 ≥ 14px 粗）② 白字 ③ 逐圖 overlay。沒有任何「髒」的描邊或發光。
4. **逐圖手調的 overlay（`--opac` 0.15 / 0.2 / 0.5）**：亮而雜的櫻花街景 0.5、暗的雪屋 0.2、本來就柔和的漸層 0.15。**每張圖都有人看過**，這比任何「統一 dim」或自動演算法都穩。
5. **控制元件極度克制**：dash 鈕 36×36、radius 12、`rgba(21,18,47,.35)`、**不模糊**、無邊框無陰影；只有 hover/active 填 `#7432FF`。**唯一的彩色 = 品牌紫，只出現在「互動中」**。
6. **一致的圓角階梯**：鈕 12 / 任務列 11 / 面板 16 / Ambient 卡 18 / 預覽縮圖 12 / 設定內卡 ~10 / 開關 pill——全部落在 10–18px，沒有 4px 直角與 999px 全圓混用（除了刻意的膠囊）。
7. **貼邊 48px 的穩定邊距**：logo、語錄、左下鈕、右下鈕、Ambient 卡全部距離視窗邊 48px，所有東西對齊同一個框，畫面有「呼吸感」。
8. **微互動精準而少**：①`175ms ease-in-out` 的全域 hover；② 模式膠囊的圓球用 `translate` 滑動，按下 `scale(1.15)`；③ 時鐘 2s 淡入（延遲 .5s）；④ 完成膠囊 `cubic-bezier(.2,1.4,.4,1)` 550ms 彈性進場 + 三段 confetti；⑤ 面板 150ms。**每個回饋都 < 600ms，只有兩處（開場淡入、完成膠囊）刻意放慢**。
9. **內容會「說人話」**：問候語依時段與狀態變化（`Ready when you are` / `Still at it?` / `Late one?` / `Wrapping up or just getting started?`）、語錄每次不同、完成寫 `+1 min focused`，且主動告訴你「Your session keeps going…」。**不打斷、不吹噓，有溫度**。
10. **「選項即預覽」**：時鐘格式、尺寸、計時樣式、主題全是帶真實縮圖的卡片，選中 3px 白框——設定頁本身也像產品。
11. **模式 = 場景**：Home/Focus/Ambient 各自綁一張背景；切換時背景交叉淡化 375ms、時鐘從中央縮成右上小卡，**用空間改變表達「現在做什麼」**，不需要多一層導覽。
12. **設定抽屜與主畫面反差明確**：設定打開是純黑 + 近黑卡片，場景被黑幕壓暗——使用者清楚知道「現在在設定」，關掉後場景完整回來。

**Flocus 的缺點（我們不該學）**：① 面板（任務 500px、音景 900×600）很大、95% 不透明，會壓住場景；② 沒有閒置自動隱藏（Clear mode 還被鎖在付費，且只在滑鼠離開視窗時才生效）；③ 設定頁超長，Plus 推銷充斥；④ 預設帶「教學泡泡」會擋畫面；⑤ 動態只有淡入，**場景本身是靜態圖**（動態主題才有 canvas），所以不像 Nook 的場景那麼有生命。

---

## 6. 對 Nook 規格的具體修改（對照 `ui-study.md` §3）

原則：控制元件全部來自 **YunUI**（Popover、Dialog、Slider、SegmentedSelect、CommandPalette…）。下表只規定**外觀、行為、版面 token**，不重做元件；若 YunUI 元件預設值與下表衝突，以覆寫 token（CSS 變數）處理，不自繪控制項。

### 6.1 採用（adopt）

| 項目 | 現行 §3 | 改成（含值） | 依據 |
|---|---|---|---|
| **時鐘位置** | 頂部 `top≈8vh` | **維持頂部（Nook 場景主體在下半）**，但新增「Focus 模式時鐘移到垂直 48%（視窗中央）」：Home 時鐘在 `top:8vh`，進 Focus 以 `500ms ease-in-out` 移到中央並放大；Ambient/閒置縮成右上角卡（見下） | Flocus 的「模式 = 位置/尺寸變化」(1.7、5-11)；`[推導]` 保留 Nook 的頂部是因為場景不同 |
| **時鐘字重與字體** | Quicksand 600 + `text-shadow:0 2px 24px rgba(0,0,0,.45)` | **字重提高到 700，取消強陰影**，`font-size: clamp(76px, 11vw, 160px)` 保留，`font-variant-numeric: tabular-nums`。字體：Quicksand 700 為底（已在專案內）；若要更有性格，改用**可變字體**（Outfit 或同級開源幾何 grotesque，`wght 100–900`）以便 Ambient 降到 400 | Flocus `Degular Clock` 可變字體 112/700 無陰影 (1.2)；字體選擇是 `[推導]`，Degular 為商業字體不可直接用 |
| **小陰影只作保險** | 強陰影 | 若場景某區域亮度高，才加 `text-shadow: 0 1px 12px rgba(0,0,0,.35)`（Flocus AM/PM 與迷你時鐘用的值），不作預設 | Flocus 1.2 |
| **逐場景 overlay token** | 全域 `--dim:0` 可選 | **每個場景資料帶 `dim`（0–0.6）**：`scene.dim`，`.scene::after{background:rgba(0,0,0,var(--dim)); transition:opacity 100ms ease-in-out}`。起始建議：夜景/雨景 `.15–.20`、日景亮色 `.30–.40`、雪景/櫻花等高亮雜亂 `.45–.50`。每個場景要截圖 + 時鐘位置目視驗收 | Flocus `--opac` 0.15/0.2/0.5 (1.6) |
| **底部控制的幾何** | 48 高、999px、`rgba(12,12,16,.62)+blur 14` 玻璃列 | 保留 Nook 的單列膠囊（因為有曲名），但**質感改為 Flocus 的「35% 深色、不模糊」**：背景 `rgba(21,18,47,.35)`（可帶場景色相偏移）；**只有真的有文字的區塊才加 `backdrop-filter: blur(10px)`**；圖示 18px（現規格 20–24px 偏大）；按鈕 36×36、radius 12（列內小按鈕）；hover/active 填滿**單一強調色**（見下），`175ms ease-in-out` | Flocus dash 按鈕 (1.3) |
| **貼邊距** | 底 32px | 全 UI 統一貼邊 **48px**（手機 16px + safe-area）：時鐘外的 logo/語錄/左右控制都對齊；底部 `bottom:40px`（Flocus 實測 40）。Nook 底列置中，但離底 40px | Flocus 1.4 |
| **強調色** | 暖色 `#c2593b`，極少用 | 保留「單一強調色、只出現在互動中（hover/active/選中/進度）」的原則；顏色 Nook 自選（建議從場景取色，預設暖琥珀 `#e9a35c`），**不要紫**（Flocus 品牌色） | Flocus 5-5 |
| **圓角階梯** | 18（popover）/20（dialog）/999（列） | 收斂成：小鈕 12、任務/列表列 11→**12**、popover/面板 16、Ambient 小卡 18、dialog 20、膠囊 999。**禁止 4–8px 與 20+ 混用** | Flocus 5-6 |
| **模式切換** | 無 | 新增 **三段模式（Home / Focus / Ambient）**：用 YunUI `SegmentedSelect`，外觀依 Flocus：高 36、radius 12、選中以**滑動圓形指示**（直徑 = 軌道高度×1.1，`175ms ease-in-out`，按下 `scale(1.15)`），選中項下方 14px/600 標籤 | Flocus `.dash-mode` (1.3) |
| **Ambient 計時小卡** | 無 | Ambient 模式時鐘/計時縮成右上 `top:48 right:48` 的卡：`rgba(0,0,0,.3)` + `blur(7px)`、radius 18、236×231、內含小標籤 + 68px/400 時間 + 播放鈕；進場 `fadeIn 2s .5s both` | Flocus 1.3 |
| **計時完成** | 未規定 | **不彈 modal**。完成時：① 自動接續下一段（Focus→Break）；② 底部上方出現「✓ +25 min focused」膠囊（`bg rgba(21,18,47,.35)`、`blur(20px)`、1px 邊 `rgba(強調色,.3)`、勾勾圓 32px、數字用強調色 700）；進場 `550ms cubic-bezier(.2,1.4,.4,1)`（從 `translateY(18px) scale(.94)`），離場 `300ms ease`，停 2.5s（長休息 6s）；③ confetti：`canvas-confetti` 參數 `{particleCount:130, spread:80, startVelocity:38, ticks:150}` 從時鐘下緣發射，膠囊上再一小發 `{particleCount:40, spread:60, startVelocity:25}`；④ **必須尊重 `prefers-reduced-motion`**（只留膠囊淡入）；⑤ 灰字一行「You can keep going until you're done.」（繁中另寫） | Flocus 1.5 |
| **ETA 小細節** | 無 | 計時器/任務旁加一行小字「Done by 8:35 PM」：`new Date(now + remaining).toLocaleTimeString([], {hour:'numeric', minute:'2-digit', hourCycle})`，14px/500，`rgba(255,255,255,.7)`，**在計時開始與暫停/恢復時重算**。放在時間下方，不單獨成卡 | Flocus Task ETA 的 `Done by <strong>` (1.7) |
| **問候語/語錄** | 時鐘下方不放任何東西 | **改為可選且預設開**：時鐘上方一行問候語（30px/550，依時段與狀態變化文案，例如 `Ready when you are` / `Still at it?`），放在時鐘上方 ~21px；右上語錄 24px/600 右對齊（可關）。理由：Flocus 的溫度主要來自這裡。Nook 的頂部時鐘位置下，問候語在時鐘**下方** 12px 以避免擠到頂 | Flocus 1.2、5-9；位置是 `[推導]` |
| **入場動畫** | 載入淡入 | 初次進入：時鐘、問候語、控制各 `fadeIn 2s .5s both`（分三層錯開 +0.2s），之後的模式切換內容用 `opacity .15s linear` | Flocus 1.5 |
| **選項即預覽** | 無 | 設定中的「時鐘格式 / 尺寸 / 計時器樣式 / 場景」用帶真實縮圖的卡片：選中 `3px solid #fff`、radius 12、縮圖 16:9（170×99）；用 YunUI 的卡片/選擇元件組合，不自繪 radio | Flocus 1.1/5-10 |
| **模式綁場景** | 單一場景 | Home / Focus / Ambient **各自記一個場景與 `dim`**，切換時背景 `375ms ease-in-out` 交叉淡化（對現有的 1000ms 日夜切換不衝突：日夜/天氣用 1000ms，模式切換用 375ms） | Flocus 1.5/1.7 |
| **面板開啟指示** | 無 | 面板開著時，對應的底列按鈕保持「強調色填滿」狀態；同時只開一個面板 | Flocus 1.7 |
| **Clear mode** | 20s 閒置自動隱藏 | **保留 §3.7 的 20s 閒置規則（優於 Flocus 的「滑鼠離開視窗」）**，數值改採 Flocus 的軟隱藏：UI 淡出到 `opacity:.1`（而非 0）、`300ms ease`，任何 mousemove/keydown/touch 立即回 1；時鐘不動 | Flocus 1.5（`opacity:.1`、300ms）+ ui-study §3.7 |

### 6.2 取代（replace）

| 要替換的 | 為什麼 | 換成 |
|---|---|---|
| §3.4 `rgba(12,12,16,.62)` + `blur(14px)` 的重玻璃列 | Flocus 證明「不模糊的 35% 深色小鈕」更乾淨、不吃效能，且能在不同圖上維持一致 | `rgba(21,18,47,.35)`（可由場景主色調 mix），無 blur；有文字的曲名區才 `blur(10px)` |
| §3.2 `text-shadow:0 2px 24px rgba(0,0,0,.45)` 當預設 | 髒、有「發光」感；Flocus 零陰影靠字重與 overlay | 700 字重 + `scene.dim`；陰影僅保險用 |
| §3.5 popover `rgba(15,15,24,.94)+blur(20px)`、dialog `rgba(0,0,0,.3)+blur(10px)` 兩套 | Flocus 的面板只有**一套**：`rgba(17,24,39,.95)` + `1px rgba(55,65,81,.5)` + radius 16 | **Popover 與 Dialog 共用同一組 token**：`--panel-bg: rgba(17,24,39,.95)`、`--panel-border: 1px solid rgba(55,65,81,.5)`、`--panel-radius: 16px`（dialog 20）；blur 一律 4px（只是消除透出的雜訊）。與 ui-study §3.10「所有面板共用同一組玻璃 token」一致 |
| §3.5 dialog 遮罩 `rgba(0,0,0,.38)` | Flocus 設定打開用 `rgb(0,0,0)` × `--bs-backdrop-opacity:.5`（即 50%），`opacity .15s linear` | `rgba(0,0,0,.5)`，進出 150ms linear；Nook 的 dialog 是置中且較小，50% 仍可看見場景 |
| §3.3 Hotspot 圓環作為主要入口 | 沒有商業產品用圓環當主 UI；Flocus 的所有入口都是固定的底部工具列 + 明確標籤 | **保留 hotspot 當場景彩蛋/次要入口**，但**主入口一律走底列**（任務/音樂/記事本在左，模式/設定在右，貼邊 48px） |
| 預設字體只用 Quicksand | 單一圓體在 UI 小字上辨識度低 | 時鐘/標題/問候語用 display 字體（見上），**UI 小字（13px 以下、設定、面板內文）改用 Inter 400/500/600**，鈕字距 `-0.0375em` |

### 6.3 YunUI 元件對應（只規定外觀與行為）

| 需求 | YunUI 元件 | 規定的外觀/行為 |
|---|---|---|
| 底列的場景/音量/曲目/計時 | `Popover` | 位於觸發鈕上方 8px；`--panel-*` token；開 150ms（`opacity 0→1`、`translateY(8px)→0`、`scale .95→1`），同時只開一個；Esc / 點外面關閉 |
| 任務、設定、快捷鍵說明 | `Dialog` | 置中（設定可選「右側抽屜」：寬 `min(934px, 100vw)`，左 232px 導覽 + 右內容，**場景被 50% 黑幕壓暗**；≥ 700px 才用抽屜，窄螢幕改全螢幕）；任務面板也可貼左下成 `Popover`（500×≤416）。關閉鈕在左上 |
| 音量/混音 | `Slider` | 軌道 4–5px、thumb 13px 白圓；滑動中顯示數字 |
| Home / Focus / Ambient | `SegmentedSelect` | 見 6.1「模式切換」；3 段、36 高、圓形滑動指示 |
| 時鐘格式、尺寸、計時器樣式、場景 | `SegmentedSelect` / 選擇卡片 | 帶縮圖卡片，選中 3px 白框 |
| 全域搜尋/切換（場景、音景、指令） | `CommandPalette` | 快捷鍵 `Cmd/Ctrl+K`（Flocus 沒有，Nook 補強）；面板用 `--panel-*` token |
| 分類 chips（場景/音景分類） | `SegmentedSelect`（多選用 chips） | `radius 999`、未選 `rgba(255,255,255,.08)`、選中強調色填滿、14px/500 |
| 音景方格 | 自訂版面 + YunUI 按鈕 | 5 欄，emoji 或 icon 30px + 12–13px 名稱；開啟中的項目亮、關閉的 `opacity:.6`；點擊 175ms |

### 6.4 手機（390×844）修改

| 項目 | 規格 |
|---|---|
| 版面 | logo 與語錄**置中**疊在頂部（Flocus 實測）；問候語 + 時鐘垂直置中（或維持 Nook 頂部，但要保證整組不裁切） |
| 底列 | **單列 7 項，間距 8px**，貼在 `bottom: 60px`（含 safe-area）：三個工具鈕 + 模式膠囊 + 設定；模式標籤在列下方。次要控制進 `…` |
| 時鐘 | `font-size` 約 49px（Flocus 48.75px）；Nook 現行下限 76px 較大，**手機改 `clamp(56px, 18vw, 76px)`**，確保不裁切 |
| 面板 | 任務/音樂寬 `100vw − 40px`（Flocus 350px 於 390 寬），貼在底列上方 12px；設定改全螢幕，導覽收成左側窄條 |

### 6.5 保留不變的 Nook 規格

§3.1 圖層結構（`position:fixed; inset:0`、1000ms 日夜切換）、§3.8 鍵盤快捷鍵（Flocus 沒有全域快捷鍵，Nook 的 Space/Esc/←→/`?`/J/Shift+字母**維持，反而是優勢**）、§3.7 的 20s 閒置（見上，改成 `opacity:.1`）、§3.10「不要做」清單（尤其不要硬偏移陰影——lofi.town 能用是因為整個世界觀統一）。

---

## 7. 限制與下一步建議

1. 沒有親眼看到 Plus 功能（Clear mode、Task ETA、翻頁計時器、Custom Background overlay 滑桿），以上數值取自原始碼或預覽縮圖；若要精準，需要付費帳號（超出本次授權）。
2. Flocus 的 Ambient 預設森林 overlay 值沒有單獨量測（目視約 0.4–0.5）。
3. 字體建議（Outfit 等）是推導，未在 Nook 畫面上做過 A/B；建議用 Nook 的實際場景截圖，把 Quicksand 700 / Outfit 700 並排看過再定。
4. LifeAt、lofi.town 的 app 本體與 StudyStream 房間 UI 沒有研究；若之後得到帳號再補。
5. 建議下一步：先做**單一場景（含 `dim`）+ 大字時鐘 + 底部單列 + 一個 Popover** 的原型，與 `pro-flocus-home.png`、`pro-flocus-theme-morning-sakura.png` 並排比對。
