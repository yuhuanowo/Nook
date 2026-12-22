# Nook on Apple devices (web only)

Nook is a web app: no native iOS / iPadOS / macOS app. This page records what a page can and can't do on
iPhone, iPad and Mac, what Nook does with it, and what only a native app could do. Checked 2026-12 against
Apple's and WebKit's documentation and by probing WebKit 27.2 (Playwright); a WebKit probe on a Mac is not
an iPhone, so where only that backs a line, it says so.

## What Nook does

| | How | Where |
|---|---|---|
| Focus lock (專注鎖定) | Full screen, only the timer, room shortcuts off, closing asks first, no pause — giving up means holding for 3 s. Leaving is counted and reported on return. | All. Full screen: Mac, iPad; not iPhone (no element full screen). |
| Keyboard capture | Keyboard Lock API in full screen (Esc must be held). | Chrome / Edge only — WebKit has no Keyboard Lock. |
| A real lock on iPhone / iPad | The first lock explains **Guided Access** (Settings → Accessibility → Guided Access, triple-click): the system then allows only this screen until a passcode. A page can't start it. | iPhone, iPad |
| Focus mode | Optional: the room runs the person's own shortcut with `on` / `off` through `shortcuts://x-callback-url/run-shortcut`, e.g. to turn a Focus on while locked. | iPhone, iPad, Mac (Shortcuts app) |
| Picture in picture | Safari has no Document PiP, so the timer is drawn on a canvas and streamed into a `<video>`; PiP's play / pause runs the timer. | Safari (iPhone, iPad, Mac); Chrome uses Document PiP |
| Now Playing | Media Session: the lock screen, Control Center and the Mac's menu bar show the music or the timer, with play / pause. | All |
| Icon badge | Badging API: the installed app's icon shows the minutes left in a running focus. A page in the background is slowed or suspended, so the number can lag until the page runs again. | Home Screen app (iOS 16.4+), Dock app (macOS 14+) |
| Screen stays on | Screen Wake Lock while the timer runs. | All (Home Screen apps since 18.4) |
| Leaving detection | `visibilitychange`, plus elapsed time on return: iOS suspends a page in the background, so timeouts don't run there (WebKit bug 207256); 離開多久就暫停 pauses retroactively. | All |
| Icon | `design/icon.svg` → `pnpm icons`: full-bleed `apple-touch-icon` (the system rounds it). | All |

## What a web page can't do (native only)

- Block other apps or websites (Screen Time: FamilyControls / ManagedSettings, with an Apple entitlement).
- Start Guided Access or single-app mode (`requestGuidedAccessSession` needs an MDM-supervised device).
- Hide the Mac's Dock and menu bar or disable app switching (`NSApplication.presentationOptions`), or filter
  the keyboard and mouse system-wide (CGEventTap with Accessibility permission).
- Live Activities and the Dynamic Island (ActivityKit), widgets, Control Center controls, Focus filters.

## Probed in WebKit 27.2 (Playwright, iPhone / iPad / Mac profiles)

Present: video PiP, `canvas.captureStream`, Screen Wake Lock, Media Session, Web Share, `roundRect`.
Absent: Document PiP, Keyboard Lock, Vibration, canvas `filter` (so the PiP backdrop is blurred by hand).
Full screen and Pointer Lock: Mac only. Push, Notification and Badging: only in an installed web app.

## Not verified

Notification action buttons; Media Session actions on each surface; whether iOS keeps a canvas-stream PiP
alive in a Home Screen app (WebKit bug 262479 reports trouble on iOS 18); background Web Audio when locked;
whether opening `shortcuts://` asks for confirmation; Stage Manager / Split View, Apple Pencil hover.
