# Nook 背景美術素材調查（授權可用於公開網站產品）

> 文中的截圖與素材圖檔太大，不放在 repo：保存在 `Study/reference/nook-research/docs/research/`（同樣的相對路徑）。

調查日期：2026-12-02。範圍：itch.io、OpenGameArt、CraftPix（經 itch/OGA 轉載）、Getly、Pixabay 類（見末段）。
方法：每個候選都實際開啟頁面（WebFetch / Playwright）抄授權原文；預覽圖已下載到 `assets/`，並逐張目視評分。
免費 CC0 的兩包已下載到 `assets/files/<slug>/` 供評估（付費素材一律未下載）。

> 重要前提與誠實聲明
> - 本文不是法律意見。「能否用於公開網站」是依授權原文的字面判斷；凡原文沒講清楚的標 **UNCLEAR**。
> - 絕大多數 itch.io 像素背景的授權是「可商用、可修改，但不可轉散佈原始檔」。Nook 是網站，瀏覽器必須把圖片送到使用者端，使用者技術上能下載。這在字面上是否算「redistribute」沒有任何一位作者明說，只有 CC0 / CC-BY 完全沒有疑慮。標「灰區」的都建議先寫信問作者（一封信即可，作者通常很快回覆）。
> - 找不到 lofi.co 那種「日系動漫插畫小木屋」風格的可授權素材：這類是商業插畫師作品，沒有公開販售的商用背景包。找到的都是像素風。
> - 預覽圖若含作者 logo / 標題字，是商品頁原圖；實際下載檔不一定有（OGA 那包已下載確認無浮水印）。

---

## 一、排名短名單（8–12 個）

評分是「看起來是否漂亮、舒服、像 lofi / 豐井風，而不是廉價遊戲素材」。

| # | 縮圖檔名 | 名稱 / 作者 / URL | 價格 | 授權原文摘錄 | 能否用於公開網站產品 | 需標註？ | 解析度 / 分層 / 動畫 / 日夜雨 | 美感 | 適合 Nook 場景 |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `guttykreum-japan-vol2-night-farmhouse.png` `guttykreum-japan-vol2-konbini.png` | **The Japan Collection: Backgrounds Vol. 2**（夜景）— GuttyKreum — https://guttykreum.itch.io/the-japan-collection-backgrounds-vol-2 | US$11.99（原價 19.99，Black Friday 7 折，會變動） | "Credit is required. If you wish to further help support my work, please provide a link to my Itch shop…" / "(a) use the Licensed Asset and any Derivative Works as part of both Non-Monetized Media Products and Monetized Media Products…" / "(c) used for the Purchaser's commercial use in which case it may be distributed, sold and supplied…" / "A Licence does not allow the Purchaser to: … (b1) Use, sell, share, transfer, give away, sublicense or redistribute the Licensed Asset or Derivate Works other than as part of the relevant Media Product; or (c1) Allow the user of the Media Product to extract the Licensed Asset or Derivative Works and use them outside of the relevant Media Product." 頁面標 "No generative AI was used." | **灰區（偏風險）**：允許商用、可做衍生；但 (c1) 禁止「讓產品使用者抽出素材在產品外使用」。網站圖檔可被右鍵另存，字面上有衝突。建議寫信向作者取得「web app 內嵌、使用者可見」的書面許可，或把圖處理成不易直接取用的形式（切片、疊 shader、僅輸出影片/canvas——只能降低風險，不能取代許可）。 | 必須。連結 itch 店或 Twitter | 10 張夜景；4000x4000 / 2000x2000 / 1920x1080 / 1280x720；PNG + GIF + MP4（動畫+靜態）；附 RPG Maker battleback 裁切。無分層（成品插圖）。無雨變體，皆夜景（深夜、雲動、燈火）。 | **5** 這是全場最接近 1041uuu / 豐井的作品：日本郊區夜景、電線桿、窗燈、流動夜雲、細節紮實、色調一致，毫無遊戲素材感。 | 夜晚學習（日本郊區夜、農舍亮窗）、深夜 |
| 2 | `guttykreum-japan-vol1-sunset-street.png` `guttykreum-japan-vol1-day-street.png` | **The Japan Collection: Backgrounds**（Vol. 1）— GuttyKreum — https://guttykreum.itch.io/the-japan-collection-backgrounds | US$14.99（原價 24.99，會變動） | 同上（相同授權條款，含 (b1)(c1)；"Credit is required and very much appreciated."） | 同上：**灰區（偏風險）** | 必須 | 13 張日景 + 2 張夜景（後補）；4000x4000 / 2000x2000 / 1920x1080 / 1280x720（夜景為 4000x2000 等）；PNG / GIF / MP4 / WEBM；動畫+靜態。含黃昏街道、自動販賣機、鄉間車站等。 | **5** 日本住宅街、電線、黃昏雲，品質與 Vol.2 同級（同一位作者，風格完全一致）。 | 午後 / 黃昏讀書、街景、車站旁 |
| 3 | `oga-lofi-rainy-window.png` | **Animated Lofi Pixel Art Background (320x180)** "Rainy By Window" — jaymeehuynh (Fading Pixels) — https://opengameart.org/content/animated-lofi-pixel-art-background-320x180 | 免費 | 頁面 License(s): **CC0**。作者說明："I wanted to share it with the game development community for free… PNG Sprite Sheet (Native resolution: 320x180 px per frame) / JSON Data file / Images Sequence in Full HD for video making / GIF Preview"。已下載確認：43 幀 FullHD PNG，無浮水印（`LoopInfo.txt`: "thunder striking loop from 1-8 / main loop from 9-43"）。 | **可**。CC0 無任何限制，含公開網站。 | 不需要（作者希望訂閱他的 YouTube，非義務） | 320x180 原生，spritesheet + JSON，另附 1920x1080 序列幀；整張動畫（雨絲、閃電循環 + 主循環）；單一場景，夜間雨；無分層 | **4.5** 窗邊下雨：哥德式拱窗、枯樹霧林、燭光，氣氛與完成度極高。缺點：偏 dark fantasy（石牆、燭台），不是日系溫暖風，且僅此一張。 | 「雨天窗邊」主打場景、深夜讀書 |
| 4 | `oga-cityscape-pastel.png` | **animated cityscape background/wallpaper** — kotnaszynce — https://opengameart.org/content/animated-cityscape-backgroundwallpaper | 免費 | License(s): **CC0**；描述 "nice animated cityscape =) 256x128 px"；檔案：zip（25 幀 PNG）+ 2 個 GIF（256x128、1024x512）。 | **可**（CC0） | 不需要 | 256x128 原生（像素很大，需最近鄰放大）；25 幀動畫；單一場景（黃昏河岸、櫻花樹、兩人一狗、鐵橋上通過的電車、夕陽）；無分層 | **4** 粉彩 lo-fi 氣氛濃，有「電車通過」，非常符合豐井風情。缺點：解析度極低，放到 1080p 會很粗；整體偏低彩度、顆粒（dither）風格。 | 河岸 / 海邊小鎮黃昏、電車 |
| 5 | `catfood-cabin-rain.png` | **Pixel Game Graphic: Cabin in the forest 1920x1080 FHD PNG & Rain Animated** — catfoodbandit（原帳號 snowpixelart，現已轉址 catfoodbanditstudio）— https://catfoodbanditstudio.itch.io/game-art-background-cabin-in-the-forest-1 | 個人用免費（Name your own price）；商用「至少捐 US$1」 | "This Asset pack is free for gamedev and everyone. For personal use is all free if you use as a commercial just donate at least 1 buck for my Iced Americano." / "Rule : - Don't claim as you own just give me a little credit. - For personal use is Free tagged me what you do commercial use just tip me at least one buck…" | **可（字面）**：商用 = 捐 $1 + 給 credit。未提及轉散佈限制，**未提 AI、未提修改**，視為 UNCLEAR（修改權未明寫）。建議留下付款紀錄並寫信確認可修改/嵌入網站。 | 必須（credit） | 1920x1080；三個版本：No Rain / Rain / Animated（雨 + 飄落葉 GIF）；.rar 1.7MB；無分層 | **4** 森林小屋、紫藍夜、門廊暖燈、下雨落葉，正是 lofi.co「森林木屋」的像素版，整體偏暗但氣氛好；細節較簡（樹林重複感）。作者自稱新手，未見多場景。 | 森林木屋夜雨（直接對應 lofi.co 小木屋） |
| 6 | `eder-pixel-city-pastel.png` `eder-city-layers.png` | **Pixel Art City Backgrounds** — edermunizz — https://edermunizz.itch.io/pixel-art-city-backgrounds | US$4.50（原價 9，五折，會變動） | "You can use in commercial or free projects." / 無限專案數、可修改 / "You can NOT re-distribute the file, no matter how much you modify it, you can use it but not share or re-sell it." | **灰區**：商用可；禁止轉散佈檔案。網站內嵌是否算散佈未明說。 | 頁面未要求 | 3 座城市：7 層（normal/day/night）、15 層（normal/sunset/night）、9 層（day/sunset/sunset-night/night）；PNG + PSD（全部分層）；附天空/月亮 PSD、Unity 範例。解析度未標（預覽約 512x256 級，需放大）。 | **4** 粉紫霓虹夜城，分層可做視差，氣氛很 lo-fi。但是「天際線剪影」類型，偏通用，不是豐井式的街角生活感。 | 夜城 / 黃昏城市（視差分層，日夜可切換） |
| 7 | `davidpanda-sunset-beach.png` | **Sun Set Beach Backround** — davidpanda — https://davidpanda.itch.io/sun-set-beach-backround | 免費版 $0；Extended（全場景 + 分層 PNG）US$2 起 | "You're free to use these assets in personal and commercial projects. Please don't redistribute, resell, or claim them as your own. Credit is appreciated but not required." | **灰區**（同上，禁止 redistribute） | 不需要 | 320x180（Aseprite）；3 種日落變體；$2 版含完整視差分層 PNG；有 GIF 預覽（動態） | **3.5** 夕陽海邊小營地，色彩暖、可愛、有海鷗與漁船；但像素偏鮮豔「遊戲感」，不夠 lo-fi 的低飽和。 | 海邊小鎮黃昏（暖色調點綴） |
| 8 | `feony-night-forest-cyber.png` | **Animated Pixel-Art Backgrounds Free** — Feony Labs — https://feony-labs.itch.io/animated-pixel-art-backgrounds-free | 免費 | "LICENCE: (Extended Commercial License) You can use this resource pack free of charge for both personal and commercial projects. The number of projects is unlimited. It can be modified according to your specific needs. No author's credit is required, but we would appreciate it. This asset cannot be resold." | **大致可**（只禁「resell」，未禁嵌入網站；仍建議留意） | 不需要 | 4 張動畫背景 480x270（其中 1 張 480x540）+ 3 張高解析 bonus（5000x2676 等）；Unity package + sprites；178MB | **3.5** 夜晚森林 + 遠方科幻城，畫工精緻有層次；但題材偏賽博幻想，不是日常溫馨。 | 夜間森林（若接受科幻色彩） |
| 9 | `shiroze-stormy-mountains.png` | **Stormy Mountains** — Shiroze — https://shiroze.itch.io/stormy-mountains | 免費（Name your own price） | "Allowed: ✓ Use in personal and/or commercial video game projects ✓ Edit to fit your need / Not Allowed: ✗ DO NOT redistribute, resell, or re-upload, whether edited or not ✗ DO NOT use for AI training or NFT projects" | **UNCLEAR**：只寫 "video game projects"，Nook 不是遊戲；且禁 redistribute。 | 不強制（"Credit is appreciated"） | 640x360 → 2560x1440；15 層；含雨動畫；視差；PNG | **3** 雨中山崖，畫得扎實但冷硬，無人居住感，不 cozy。 | 雨天山景（輔助） |
| 10 | `jellytempo-rain-effect.png` | **2D Pixel Art Rain Effect** — Jellytempo — https://jellytempo.itch.io/2d-pixel-art-rain-effect | US$1 起 | "License: Game Asset Use License — This asset pack can be used in any commercial or non-commercial project, you may modify the assets as you wish. Attribution is not required, but appreciated" / "can't be resold or redistributed even if modified, but can be used in published and distributed games." | **大致可**：明說「可用於已發佈、散佈的遊戲」，網站較接近此情境，但仍是「遊戲」措辭 → 輕微 UNCLEAR。 | 不需要 | 非背景，是雨絲疊加層：256x224 透明 spritesheet 6 幀 + 單雨滴 16x224 6 幀 | 工具類，不評分（可疊在任何背景上做雨天變體） | 疊加層：把任何背景變成雨天（也可自己用 canvas 做） |

> 備註：#1、#2 是風格上唯一達標的來源，也是授權風險最高的來源；#3、#4（CC0）是唯一零授權風險的。

---

## 二、被淘汰的候選（附一句話原因）

| 縮圖檔名 | 候選 | 原因 |
|---|---|---|
| `pixel-salvaje-japan.png` | Background Parallax (Japan) — pixel_Salvaje, $2.50 | 授權可商用（"Can be used for commercial or free projects… Do not redistribute or resell it."），但是橫向捲軸平台遊戲素材（含主角跳台），富士山 + 城市很通用，遊戲感重。 |
| `benhur-city-night.png` | City Night Background Pack — benhurdincer, $1+，CC BY 4.0（頁面寫 "Credit is not mandatory"，與 CC-BY 矛盾） | 授權矛盾（CC-BY 本應強制署名）；最大 1024x576；剪影大樓過於簡單，像教學素材。 |
| `gamespritehub-pixel-city.png` | Pixel City Background Pack — gamespritehub, €3, "License: CC0 – free for commercial and personal use" | 授權很乾淨，但頁面標示 "AI Assisted"，畫面是通用城市 / 廢墟，非 lofi，且有社群質疑。 |
| `ansimuz-warped-storm.png` | Warped Storm Night — ansimuz, $3.50 | 賽博平台遊戲風，附磚塊地板與管線 tileset；授權寬鬆（"You may use these assets in personal or commercial projects."），但風格不符。 |
| `getly-severin-lofi-loops.png` | Autumn Rain Town / Midnight Library / Winter Cabin Nights（Getly 賣家 Severin，$4.49，MP4 4K 循環） | 題材看似完美（咖啡店窗、電車站、夜間洗衣店；"Personal and commercial use… Do not resell or redistribute the raw files."），但預覽圖明顯是程式生成式的對稱平面像素畫（Winter Cabin 預覽的平塗與噪點），一家賣 369 件商品的新店，質感像 clip art；且「raw files」措辭下 MP4 直接上網即灰區。未下載。 |
| `thighlight-town-pack.png` | Town Background Pack Free Sample — Thighlight | 半寫實 AI 風格（全是 AI 感建築與 neon 招牌），與像素 / 動漫 lo-fi 不合。 |
| `itsu-cafe-backgrounds.png` | Cafe Backgrounds Pack — Itsu | 授權可商用但「不可轉售/轉散佈、不可用於 AI」；風格是粗描線卡通 VN 背景，沒有動畫，較平。 |
| `amorlea-cozy-bakery.png` | Cozy Bakery – Cafe Background Set — Amorlea, $1 | 看起來是 AI 生成的奶茶色插畫，正方形 1024x1024，無動畫；授權未見。 |
| `gtijared-lofi-breeze.png` | lofi breeze — gtijared | 是角色 sprite（沙發上的人），不是背景；授權只寫 "do what you wish, but at least a mention would be nice"（UNCLEAR）。 |
| `wolfwatchman-train-station.png` | Train Station Background Animated — WolfWatchman | 縮圖是平塗紅磚牆磚面 tile，品質低，授權頁無文字。 |
| `twojyou-city.png` | 2JU's City background — TwoJYou, $1 | 授權 "personal and commercial use as long as credit is given… cannot resell/redistribute"；畫面是黑剪影橋與城市，簡陋且預覽圖含大 logo。 |
| `premedlynx-rainfall.png` | RainFall Background — PremedLynx | CC-BY（"Credit is required"）可用，但是 128x128 小 tile 的平台遊戲視差，太簡單。 |
| `lifeinpixels-sunset.png` | FREE Sunset 2D pixel art background — Life in pixels | 授權可商用、禁止原樣轉散佈，但畫面為 320x160 遠景湖景，解析度太低、色塊粗糙。 |
| `oga-stealthix-backgrounds.png` | Pixel-Art Backgrounds — stealthix（CC0） | 授權乾淨，但是 9 張通用 RPG 場景（洞穴、沙漠、海灘），毫無氛圍。 |
| `oga-craftpix-night-city.png` | Night city pixel art background — CraftPix（OGA-BY 3.0） | OGA-BY 需署名；576x324 多層，但非動畫、風格通用（類似遊戲背景包）。 |
| `vaka-drizzling-rain.png` | Japanese-style Horror & Modern Japan Pixel Art — Vaka, $8 | 是 RPG Maker 地圖 tile / props，不是完成的背景場景（需自己拼）。 |
| `gametorch-neotokyo.png` | Neo-Tokyo Alleyways Sprite Pack — GameTorch（CC0） | 頁面明寫 "All assets were generated on GameTorch" 即 AI 生成，且是零散 sprite，不是場景。 |
| （未存圖） | Japanese Food & Market Pack — Tnypixels | 是食物 / 攤位 / NPC sprite，非背景。 |
| （未存圖） | AutumnTown — Nirva | 是 platformer 道具 / tile 包，不是背景；授權寫可商用免署名。 |
| （未存圖） | Soft Drizzle — Lartu | 是一款 64x64 視覺小說遊戲，不是素材。 |
| （未存圖） | Parallax Sunset — KingKelpo | 預覽轉出為失真的色塊（GIF 調色盤），授權只有 "Give credit if used"，品質不明且極簡，略過。 |
| （未存圖） | Animated Pixel Backgrounds — ApplesGaming €1 | 三張海灘關卡動畫（遊戲關卡風），授權頁無文字（UNCLEAR）。 |
| （未存圖） | Sunset City – Background LITE — ansimuz | 平台遊戲視差，224 高。 |
| （未存圖） | Free Pixel Art Street Backgrounds — CraftPix（free-game-assets） | 格鬥遊戲街景，授權指向 craftpix.net/file-licenses/（我沒有展開驗證）；遊戲素材感。 |
| （未存圖） | Visual Novel Backgrounds – Train — Sigelus | 頁面已不存在（"We couldn't find your page"）。 |
| （未存圖） | Cozy Interior (shubibubi)、Cozy Asset Pack "dayoff" (MisterDll)、Pixel Interiors (floatfloatart) | 皆為室內 tile 包，不是完成背景；搜尋摘要稱免費版不可商用 / 授權依留言，我沒有逐頁驗證，標 UNCLEAR。 |
| （未存圖） | Pixabay / Pexels | 未找到符合風格的像素動畫背景；其授權原則上禁止「單獨散佈素材」，不適合當產品內建素材包（我沒有逐項驗證，僅作排除）。 |

---

## 三、建議的起手式（3–5 張，風格盡量一致）

**方案 A（推薦：品質最高，需處理一個授權確認）— 日本街景系列，同一位作者，風格完全一致**
1. 夜晚學習：Vol. 2 農舍亮窗夜景（`guttykreum-japan-vol2-night-farmhouse.png`）
2. 深夜街道：Vol. 2 其它夜景（konbini 一類）
3. 黃昏讀書：Vol. 1 黃昏街道（`guttykreum-japan-vol1-sunset-street.png`）
4. 午後：Vol. 1 日間街景
5. 雨天：以上任一張 + 自製 canvas 雨絲 / Jellytempo 雨層疊上去

成本約 US$27（兩包）。優點：格式含 MP4/WEBM、解析度高、風格一致、真正是 1041uuu 路線。
**行動前必做**：寫信給 GuttyKreum，請對方書面確認「在公開免費網站內嵌背景並讓瀏覽器載入」是否在 (c1) 之外。若對方不同意或不回覆，就不要用方案 A。

**方案 B（零授權風險，免費）— 混搭但都是「暗調、柔光、像素」**
1. `oga-lofi-rainy-window`：雨窗（CC0）
2. `oga-cityscape-pastel`：黃昏河岸 + 電車（CC0）
3. `catfood-cabin-rain`：森林木屋夜雨（捐 $1 + credit）
4. `davidpanda-sunset-beach` 或 `feony-night-forest-cyber`（僅在接受風格落差時）

取捨：方案 B 的四張出自四位作者，解析度從 256x128 到 1920x1080 不等，需統一用 `image-rendering: pixelated` + 同一組色調濾鏡（例如整體降飽和、加暖色暈影）才能看起來像一套；氛圍偏暗與歐式，缺少「日本街道」這個最想要的主題。

**我的建議**：先用方案 B 的 #1、#2（CC0）當 MVP 零風險上線；同時寄信給 GuttyKreum，拿到許可後再買 Vol.1 + Vol.2 作為主力背景。#3 木屋視作選用。

### 技術備註
- 動畫形式：OGA 兩包是逐幀 PNG（可做 spritesheet 或轉 WebM/MP4）；Gutty 提供 MP4/WEBM/GIF，網站建議轉 WebM/AV1 或 H.264 mp4，GIF 過大（上面一張 GIF 就 2MB+）。
- 沒有任何一個找到的素材同時滿足「日系 + 雨 + 夜 + 動畫 + 乾淨授權」；雨天需另外疊加層（Jellytempo 或自製 canvas）。
- 下載到本機的檔案：`assets/files/oga-lofi-rainy-window/`、`assets/files/oga-cityscape-pastel/`（皆 CC0）。`assets/raw/` 為評估時下載的商品頁預覽圖（非素材本體），可刪。

縮圖目錄：`/Users/yuhuan/Documents/YZU/Study/nook/docs/research/assets/`
