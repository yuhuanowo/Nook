# Nook TODO（依序做；中途新提的問題只加到最後，不打斷）

最後更新：2026-12-06。完成的項目打勾並寫 commit。

## A. 現有問題（先修）
- [x] A1 時鐘數字每秒換時整體會移位置（動畫與排版要穩定）
- [x] A2 浮動面板的出現／離開／切換動畫割裂（統一）
- [x] A3 氛圍模式無法互動
- [x] A4 Spotify 浮動膠囊空白（已修 64d3395，再整體檢查一次所有浮動元件間距）

## B. 已取得授權的 1041uuu 圖
- [x] B1 從「只在本機」改成正式場景：放進 public/scenes、寫 CREDITS（作者、許可）、場景定義
- [x] B2 完整適配：場景光色、手機／桌面取景、熱點、presence 光點、天氣（雨／雪疊加）、日夜

## C. 之前提過、還沒完成
- [x] C1 OAuth：Google、GitHub、Discord＋通用 OAuth/OIDC（環境變數設定）；帳號頁顯示可用的登入方式
- [x] C2 帳號同步收尾（已可註冊、2 秒內同步）；好友、群組、週排行、AI 記憶（資料庫）
- [x] C3 音樂（Apple MusicKit 待你決定 US$99 或申請免費；Spotify 完整播放需要你建 Spotify App 給 Client ID）：YouTube／YouTube Music 貼連結播放（可見的小播放器）、SoundCloud、Spotify／Apple Music／網易雲／Bandcamp 官方嵌入、Spotify SDK（自填 Client ID 模式）、Apple MusicKit（待決定 US$99 或免費申請）
- [ ] C4 AI 讀書夥伴：Agent SDK 完整支援（附件、圖片、自訂 base URL、模型選擇、串流思考）、更嚴的用量限制（每人每天、登入才能用）、分級路由（本機指令 → 快速模型 → 深度模型）、記憶蒸餾
- [ ] C5 英文介面（i18n）

## D. 新功能
- [ ] D1 生成背景（參考 Flocus）：漸層與動態漸層（Thermal、Cotton、Lava Lamp…）用 WebGL/CSS 即時產生
- [ ] D2 Flocus 設定頁全部功能比對與補齊（app.flocus.com/focus/settings）
- [ ] D3 各城市夜景＋即時天氣（程序化城市天際線，參考 marianmeres/cityscape，MIT）
- [ ] D4 Gemini 點子挑選實作：幽靈燈火（好友過去同時段的專注）、全站天象共鳴、專注動量自適應聲畫、點燈儀式、專注標本卡、共燃營火、主動微介入、時空膠囊連結＋明信片
- [ ] D5 端到端互動改走點對點（WebRTC data channel），伺服器只做配對；更多計算放在本機
- [ ] D6 iOS／iPadOS／macOS Safari 能力研究與實作：主畫面 Web App、推播、Badging、Media Session 鎖定畫面與動態島（用播放狀態顯示計時）、螢幕使用時間的可行替代

## F. 中途新提（依序接在後面）
- [ ] F1 場景裡的環境音來源（lofi.co 式）不見了：點場景裡的雨、火、窗等可直接開關並調音量
- [x] F2 音樂面板「電台」：沒有封面圖、選法很粗糙（膠囊按鈕一排）→ 有封面的電台卡片、正在播的狀態、上一台/下一台
- [ ] F3 即時生成音樂不夠多不夠豐富：更多風格（lofi、jazz、piano、ambient、bossa、chiptune…）、更多樂器與段落變化

## E. 持續
- 效能：每次改動順手量首載大小與重繪
- 每項改完：測試、YunUI 稽核、手機＋桌面截圖、commit
