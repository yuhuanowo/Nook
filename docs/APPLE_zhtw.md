# Nook 在 Apple 裝置上（純網頁）

Nook 是網頁 App，沒有原生的 iOS／iPadOS／macOS App。這份文件記錄網頁在 iPhone、iPad、Mac 上能做什麼、做不到什麼，Nook 用了哪些，以及哪些只有原生 App 做得到。

資料在 2026 年 12 月對照 Apple 和 WebKit 的官方文件查證，並用 Playwright 實測 WebKit 27.2。在 Mac 上測的 WebKit 不等於 iPhone，所以只靠這種實測支持的項目都會註明。

## Nook 做了什麼

| | 怎麼做 | 哪裡有效 |
|---|---|---|
| 專注鎖定 | 全螢幕、只剩計時器、停用房間快捷鍵、關頁面前會先問、不能暫停（放棄要按住 3 秒）。離開會被記錄，回來時告訴你。 | 全部。全螢幕只有 Mac 和 iPad，iPhone 沒有元素全螢幕。 |
| 鎖住鍵盤 | 全螢幕時用 Keyboard Lock API（Esc 要長按）。 | 只有 Chrome／Edge，WebKit 沒有 Keyboard Lock。 |
| iPhone／iPad 真正的鎖定 | 第一次鎖定時教你開「**引導使用模式**」（設定 → 輔助使用 → 引導使用模式，連按三下）。開啟後系統只允許這個畫面，要密碼才能離開。網頁無法自動啟動它。 | iPhone、iPad |
| 專注模式 | 可選：鎖定時透過 `shortcuts://x-callback-url/run-shortcut`，帶 `on`／`off` 執行你自己建立的捷徑，例如開關專注模式。 | iPhone、iPad、Mac（捷徑 App） |
| 子母畫面 | Safari 沒有 Document PiP，所以把計時器畫在 canvas 上、串成 `<video>`。子母畫面的播放／暫停鍵就是計時器的開始／暫停。 | Safari（iPhone、iPad、Mac）；Chrome 用 Document PiP |
| 正在播放 | Media Session：鎖定畫面、控制中心、Mac 選單列顯示音樂或計時器，可以播放／暫停。 | 全部 |
| 圖示角標 | Badging API：裝好的 App 圖示顯示專注還剩幾分鐘。背景的頁面會被降速或暫停，所以數字可能要等頁面再執行時才更新。 | 主畫面 App（iOS 16.4+）、Dock App（macOS 14+） |
| 螢幕常亮 | 計時時使用 Screen Wake Lock。 | 全部（主畫面 App 從 18.4 起） |
| 離開偵測 | `visibilitychange` 加上回來時的時間差。iOS 會把背景頁面凍結，計時器不會跑（WebKit bug 207256），所以「離開多久就暫停」會在回來時往回補算暫停。 | 全部 |
| 圖示 | `design/icon.svg` → `pnpm icons`。`apple-touch-icon` 鋪滿整個方形，由系統自己加圓角。 | 全部 |

## 網頁做不到的（只有原生 App 可以）

- 封鎖其他 App 或網站：需要螢幕使用時間的 FamilyControls／ManagedSettings，還要 Apple 核發的權限。
- 啟動引導使用模式或單一 App 模式：`requestGuidedAccessSession` 只能用在 MDM 監管的裝置。
- 隱藏 Mac 的 Dock 和選單列、禁止切換 App（`NSApplication.presentationOptions`），或在整個系統攔截鍵盤滑鼠（CGEventTap 加輔助使用權限）。
- 即時動態和動態島（ActivityKit）、小工具、控制中心按鈕、專注模式過濾器。

## WebKit 27.2 實測（Playwright，iPhone／iPad／Mac 設定檔）

- **有：** 影片子母畫面、`canvas.captureStream`、Screen Wake Lock、Media Session、Web Share、`roundRect`。
- **沒有：** Document PiP、Keyboard Lock、震動、canvas `filter`（所以子母畫面的背景模糊是手刻的）。
- **只有 Mac：** 全螢幕、Pointer Lock。
- **只有裝成 App 才有：** 推播、通知、角標。

## 尚未驗證

- 通知上的動作按鈕。
- Media Session 各個操作在不同介面的表現。
- iOS 主畫面 App 裡，canvas 串流的子母畫面能不能持續（WebKit bug 262479 回報 iOS 18 有問題）。
- 鎖定時背景的 Web Audio 會不會繼續播放。
- 開啟 `shortcuts://` 會不會先跳確認。
- 台前調度、分割畫面、Apple Pencil 懸停。
