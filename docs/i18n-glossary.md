# Nook i18n glossary and conversion guide

Nook speaks Traditional Chinese (zh-TW, the source language) and English (en). This file is the brief for converting the remaining features. Read it top to bottom once, then work through your feature's checklist.

## How it works (next-intl, no locale routing)

- Messages live in two JSON files at the repo root: `messages/zh-TW.json` (source of truth) and `messages/en.json`. Same keys, same `{variables}`. Namespaced per feature.
- Components use next-intl: `const t = useTranslations("room")` then `t("hero.pause")`. Plurals and variables are ICU: `"{count, plural, one {# source} other {# sources}}"`, called as `t("sources", { count })`. Chinese uses `"{count} 個來源"` (no plural form needed).
- Outside React (toasts, canvas text, plain modules): `import { tr } from "@/i18n/translator"`, then `tr("room")("hero.pause")`. It reads the room's language at call time. For dates and numbers outside React use `currentLocale()` from the same file. Inside React prefer next-intl's `useFormatter()`.
- Server code (route handlers, server components under `<Suspense>`): `getTranslations("ns")` from `next-intl/server`. The language comes from the `nook-lang` cookie (`src/i18n/request.ts`). Never read the cookie in the root layout: it would make the whole static shell dynamic.
- The language is a room setting (`useRoomPrefs().lang`, persisted, synced with the account, mirrored to the `nook-lang` cookie and `<html lang>` by `Providers.tsx`). Switch: Settings, Appearance, Language row.
- Keys are type-checked from `messages/zh-TW.json` (`src/i18n/next-intl.d.ts`). A wrong key fails `tsc`. A key present in zh-TW but missing from en (or the reverse, or with different variables) fails `npx vitest run src/i18n`.
- YunUI components read their own strings from the top-level `common`, `components` and `content` namespaces of the same files (`Providers.tsx` hands next-intl's `useTranslations` to YunUI as its `useT` adapter). When a YunUI component gets a hard-coded string, fix it in `vendor/yunui` (a prop with an English default), not in Nook.
- Companion prompts stay Chinese. The reply language is a per-locale line: `langLine(lang)` and `replyLine(lang)` in `src/lib/agent/prompt.ts`. The companion answers in the language the student writes in. Things it starts itself (reminders, daily review, job summaries) use the room language (`userLang(userId)` in `src/i18n/server.ts`). Saved content is never retranslated.

## Key naming

- Namespace = feature, lowerCamel: one top-level object in each JSON file. Add a new namespace to both files at the same time.
- Keys are lowerCamel, grouped by the part of the UI: `room.hero.pause`, `settings.clock.fonts.geist`. Two levels is normal, three is the limit.
- Name by role, not by words: `title`, `desc`/`hint`, `placeholder`, `label` (aria-label), `empty`, `error`, `action` verbs like `save`, `remove`. Not `clickHere`.
- Dynamic keys are fine when the set is closed: `t(`tools.${id}`)`.
- One message per sentence. Never build a sentence from fragments; use `{variables}` for the parts that change (`"{name} 已連結"`). Word order differs between languages.
- Counts always use ICU plural in English: `{n, plural, one {# task} other {# tasks}}`.
- Do not translate: user content, file names, proper names (Spotify, Google), code, key names (`Esc`). Mark code that must stay Chinese on purpose with `// i18n: keep` on the line or the line before; a whole function with `// i18n: keep-block` on the line before it.

## Namespaces

| Namespace | What lives there |
| --- | --- |
| `room` | The shell: dock, hero, clock, menu, palette entries, celebrations, notices, shortcuts, widgets bar |
| `settings` | The settings dialog: scene, clock, appearance (look), timer, about |
| `account` | Sign-in dialog and form, Settings, Account |
| `services` | Connected services: Spotify, calendar |
| `palette` | The command palette (cmd+K) |
| `common`, `components`, `content` | YunUI's own strings. Do not add Nook text here |
| (new) | One per remaining feature, named after the folder: `companion`, `library`, `music`, `alarms`, `widgets`, `scene`, `stats`, `tasks`, `social`, `exams`, `mixer`, `api` (error messages from routes) |

## Tone (English)

- Short, plain, sentence case. "Start focus", not "Start Focus".
- Calm. No exclamation marks, no emoji, no hype ("Awesome!"). Encourage with facts, not cheers.
- Say what happened and what to do next: "Couldn't sign in. Check your email and password."
- Use "you" and contractions where they sound natural ("can't", "doesn't"). Avoid "please" and "sorry" unless something really failed.
- Menu items and buttons are verbs ("Add task"); titles are nouns ("Tasks").
- The brand is "Nook" in English. Chinese keeps 窩 Nook.
- Chinese copy stays as it is. Do not reword zh-TW while extracting it.
- The language row names each language in its own words (繁體中文 / English) and is the only place Chinese appears on purpose in English UI.

## Fixed terms

| zh-TW | English |
| --- | --- |
| 窩 Nook | Nook |
| 番茄鐘 | Pomodoro (timer) |
| 夥伴, 讀書夥伴 | Companion |
| 資料夾 | Folder |
| 錯題本 | Mistake log |
| 複習包 | Review pack |
| 單字卡 | Flashcards |
| 主畫面 | Home |
| 時鐘 | Clock |
| 專注 | Focus |
| 氛圍 | Ambience |
| 任務 | Tasks |
| 讀書房, 一起讀的房間 | Study room (the sidebar item 一起讀 is "Study together") |
| 場景 | Scenes |
| 音景 | Sounds |
| 音樂 | Music |
| 鬧鐘與倒數 | Alarms |
| 倒數 | Countdown |
| 統計 | Stats |
| 短休息 / 長休息 | Short break / Long break |
| 設定 | Settings |
| 外觀 | Appearance |
| 帳號 | Account |
| 登入 / 註冊 | Sign in / Sign up |
| 同步 | Sync |
| 小工具 | Widgets |
| 測驗 | Quiz |
| 筆記 | Notes |
| 放不下 | Won't fit here |

Add new terms here when you settle one, so the next person uses the same word.

## One full conversion (NotifyRow)

Before (`src/features/room/NotifyRow.tsx`):

```tsx
export function NotifyRow() {
  const [perm, setPerm] = useState<Perm>(read);
  const text: Record<Perm, string> = {
    granted: "已允許：分頁在背景時，計時結束、鬧鐘和提醒會跳通知。",
    default: "分頁在背景時，計時結束、鬧鐘和提醒要靠通知才看得到。",
    denied: "被擋了：點網址列左邊的圖示 → 通知 → 允許，再重新整理。",
    unsupported: "這個瀏覽器不支援通知（iPhone 要先加到主畫面）。",
  };
  return (
    <SettingRow
      title="通知"
      description={text[perm]}
      control={
        perm === "default" ? (
          <Button size="sm" variant="secondary" onClick={async () => setPerm(await Notification.requestPermission())}>
            允許通知
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">{perm === "granted" ? "開著" : perm === "denied" ? "被擋" : "不支援"}</span>
        )
      }
    />
  );
}
```

After:

```tsx
import { useTranslations } from "next-intl";

export function NotifyRow() {
  const [perm, setPerm] = useState<Perm>(read);
  const t = useTranslations("room");
  return (
    <SettingRow
      title={t("notify.title")}
      description={t(`notify.${perm}`)}
      control={
        perm === "default" ? (
          <Button size="sm" variant="secondary" onClick={async () => setPerm(await Notification.requestPermission())}>
            {t("notify.allow")}
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">{perm === "granted" ? t("notify.on") : perm === "denied" ? t("notify.blocked") : t("notify.none")}</span>
        )
      }
    />
  );
}
```

`messages/zh-TW.json`, inside `"room"` (the existing wording, moved as is):

```json
"notify": {
  "title": "通知",
  "granted": "已允許：分頁在背景時，計時結束、鬧鐘和提醒會跳通知。",
  "default": "分頁在背景時，計時結束、鬧鐘和提醒要靠通知才看得到。",
  "denied": "被擋了：點網址列左邊的圖示 → 通知 → 允許，再重新整理。",
  "unsupported": "這個瀏覽器不支援通知（iPhone 要先加到主畫面）。",
  "allow": "允許通知",
  "on": "開著",
  "blocked": "被擋",
  "none": "不支援"
}
```

`messages/en.json`, same place, same keys:

```json
"notify": {
  "title": "Notifications",
  "granted": "Allowed. When this tab is in the background, timers, alarms and reminders send a notification.",
  "default": "When this tab is in the background, you'll only see timers, alarms and reminders through notifications.",
  "denied": "Blocked. Click the icon left of the address bar → Notifications → Allow, then reload.",
  "unsupported": "This browser doesn't support notifications (on iPhone, add Nook to your Home Screen first).",
  "allow": "Allow notifications",
  "on": "On",
  "blocked": "Blocked",
  "none": "Not supported"
}
```

Other patterns you will meet:

- A string with a value: `t("login.withProvider", { name })` with `"用 {name} 登入"` and `"Sign in with {name}"`.
- A count: `t("sources", { count })` with `"{count} 個來源"` and `"{count, plural, one {# source} other {# sources}}"`.
- A non-React module: `tr("services")("cal.failed", { status })`.
- An `aria-label`, `title`, `placeholder`, toast text or `labels={...}` prop on a YunUI component is UI text too. Convert it. If YunUI has a key for it (see `common`, `components`), drop the override instead.
- A module-level constant array of labels (`const TABS = [{ label: "..." }]`) cannot call a hook. Keep the ids in the constant and look the label up in the component: `t(`tabs.${id}`)`.
- Dates and times: `useFormatter()` from next-intl (`format.dateTime(d, { weekday: "long", month: "long", day: "numeric" })`), not hand-built "M月D日" strings. Use the same call for both languages.

## Checks before you finish a feature

1. `npx tsc --noEmit -p .` (wrong keys fail here)
2. `npx vitest run src/i18n` (key parity, ICU validity, no Chinese in the English side, no Chinese left in files that are off the list)
3. Remove each finished file from the `ALLOW` list in `src/i18n/i18n.test.ts`. The test fails if a file on the list has no Chinese left, so the list only shrinks.
4. eslint and `prettier --print-width 200` on the files you changed.
5. Look at it in English on desktop and a 390 px phone: no overflow, no wrapped labels, no Chinese left.
6. Chinese e2e specs for your feature must pass unchanged. Run Playwright with `--workers=1` only.

## Remaining work, by feature

Files that still contain Chinese outside comments (counted by lines, `i18n: keep` and `keep-block` honoured). Not listed on purpose: `src/app/admin`, `src/features/admin`, `src/lib/admin` (the admin console stays Chinese) and `src/lib/agent` (prompts, which stay Chinese). Generated with a script; regenerate it by running the `hanLines` logic in `src/i18n/i18n.test.ts` over `src/`.

#### `src/` (~1 lines)

- `src/instrumentation.ts` (1)

#### `src/app/` (~2 lines)

- `src/app/manifest.ts` (2)

#### `src/app/api/` (~60 lines)

- `src/app/api/admin/companion/settings/route.ts` (1)
- `src/app/api/agent/byok/route.ts` (1)
- `src/app/api/agent/byok/test/route.ts` (1)
- `src/app/api/agent/nudge/route.ts` (6)
- `src/app/api/agent/route.ts` (9)
- `src/app/api/agent/status/route.ts` (1)
- `src/app/api/agent/threads/[id]/fork/route.ts` (3)
- `src/app/api/calendar/events/route.ts` (3)
- `src/app/api/calendar/route.ts` (13)
- `src/app/api/calendar/sync/route.ts` (1)
- `src/app/api/rooms/[code]/route.ts` (2)
- `src/app/api/rooms/route.ts` (2)
- `src/app/api/social/route.ts` (2)
- `src/app/api/study/files/[id]/route.ts` (1)
- `src/app/api/study/files/route.ts` (3)
- `src/app/api/study/items/[id]/attempt/route.ts` (2)
- `src/app/api/study/items/[id]/route.ts` (2)
- `src/app/api/study/mistakes/route.ts` (1)
- `src/app/api/week-card/route.tsx` (6)

#### `src/app/r/` (~2 lines)

- `src/app/r/[code]/page.tsx` (2)

#### `src/app/spotify-callback/` (~5 lines)

- `src/app/spotify-callback/page.tsx` (5)

#### `src/app/study/` (~7 lines)

- `src/app/study/print/[id]/PrintView.tsx` (6)
- `src/app/study/print/[id]/page.tsx` (1)

#### `src/engines/audio/` (~4 lines)

- `src/engines/audio/chime.ts` (4)

#### `src/engines/bridge/` (~24 lines)

- `src/engines/bridge/derive.ts` (24)

#### `src/engines/music/` (~23 lines)

- `src/engines/music/sources/embed.ts` (2)
- `src/engines/music/sources/generative/index.ts` (3)
- `src/engines/music/sources/generative/theory.ts` (7)
- `src/engines/music/sources/links.ts` (1)
- `src/engines/music/sources/spotify.ts` (1)
- `src/engines/music/sources/youtube.ts` (1)
- `src/engines/music/store.ts` (8)

#### `src/engines/scene/` (~91 lines)

- `src/engines/scene/gradient/presets.ts` (20)
- `src/engines/scene/local.ts` (1)
- `src/engines/scene/sprite/scenes-1041.ts` (47)
- `src/engines/scene/sprite/scenes.ts` (23)

#### `src/features/agent/` (~354 lines)

- `src/features/agent/CompanionEmpty.tsx` (13)
- `src/features/agent/CompanionKey.tsx` (16)
- `src/features/agent/CompanionReminders.tsx` (9)
- `src/features/agent/CompanionSettings.tsx` (37)
- `src/features/agent/CompanionSheet.tsx` (39)
- `src/features/agent/CompanionUsage.tsx` (13)
- `src/features/agent/NudgeBubble.tsx` (2)
- `src/features/agent/Turn.tsx` (59)
- `src/features/agent/byok.ts` (2)
- `src/features/agent/chat.ts` (15)
- `src/features/agent/local-router.ts` (14)
- `src/features/agent/observer.ts` (8)
- `src/features/agent/page-tools.ts` (38)
- `src/features/agent/steps.ts` (89)

#### `src/features/alarms/` (~53 lines)

- `src/features/alarms/AlarmOverlay.tsx` (4)
- `src/features/alarms/AlarmsPane.tsx` (37)
- `src/features/alarms/HomeTools.tsx` (3)
- `src/features/alarms/due.ts` (2)
- `src/features/alarms/useAlarmTicker.ts` (7)

#### `src/features/exams/` (~17 lines)

- `src/features/exams/ExamCountdown.tsx` (13)
- `src/features/exams/countdown.ts` (4)

#### `src/features/library/` (~83 lines)

- `src/features/library/Jobs.tsx` (19)
- `src/features/library/Kept.tsx` (19)
- `src/features/library/LibraryPanel.tsx` (14)
- `src/features/library/Quiz.tsx` (19)
- `src/features/library/StudyDoc.tsx` (7)
- `src/features/library/api.ts` (3)
- `src/features/library/items.ts` (2)

#### `src/features/mixer/` (~26 lines)

- `src/features/mixer/actions.ts` (4)
- `src/features/mixer/sleep.ts` (1)
- `src/features/mixer/sounds.ts` (19)
- `src/features/mixer/useSharedMix.ts` (2)

#### `src/features/music/` (~116 lines)

- `src/features/music/LocalFloat.tsx` (6)
- `src/features/music/MediaFloat.tsx` (16)
- `src/features/music/MiniPlayer.tsx` (13)
- `src/features/music/SpotifyFloat.tsx` (33)
- `src/features/music/SpotifyLibrary.tsx` (16)
- `src/features/music/VolumeRow.tsx` (2)
- `src/features/music/nowPlaying.ts` (13)
- `src/features/music/spotify-auth.ts` (3)
- `src/features/music/spotify-sdk.ts` (14)

#### `src/features/room/` (~97 lines)

- `src/features/room/panels/MusicPanel.tsx` (33)
- `src/features/room/panels/ScenesPanel.tsx` (11)
- `src/features/room/panels/SoundsPanel.tsx` (14)
- `src/features/room/panels/TasksPanel.tsx` (39)

#### `src/features/rooms/` (~72 lines)

- `src/features/rooms/Social.tsx` (43)
- `src/features/rooms/TogetherPanel.tsx` (26)
- `src/features/rooms/socialStore.ts` (1)
- `src/features/rooms/useRoomConnection.ts` (2)

#### `src/features/scene/` (~38 lines)

- `src/features/scene/GradientStage.tsx` (2)
- `src/features/scene/SceneStage.tsx` (3)
- `src/features/scene/SoundSpot.tsx` (2)
- `src/features/scene/WeatherSettings.tsx` (31)

#### `src/features/stats/` (~31 lines)

- `src/features/stats/StatsPanel.tsx` (30)
- `src/features/stats/aggregate.ts` (1)

#### `src/features/tasks/` (~11 lines)

- `src/features/tasks/subjects.tsx` (11)

#### `src/features/widgets/` (~431 lines)

- `src/features/widgets/WidgetGallery.tsx` (5)
- `src/features/widgets/WidgetLayer.tsx` (23)
- `src/features/widgets/kit.tsx` (9)
- `src/features/widgets/parts.tsx` (13)
- `src/features/widgets/w-more.tsx` (88)
- `src/features/widgets/w-room.tsx` (77)
- `src/features/widgets/w-study.tsx` (66)
- `src/features/widgets/w-time.tsx` (88)
- `src/features/widgets/widgets.tsx` (62)

#### `src/lib/` (~3 lines)

- `src/lib/DateField.tsx` (3)

#### `src/lib/auth/` (~4 lines)

- `src/lib/auth/server.ts` (4)

#### `src/lib/calendar/` (~30 lines)

- `src/lib/calendar/caldav.ts` (10)
- `src/lib/calendar/engine.ts` (3)
- `src/lib/calendar/google.ts` (5)
- `src/lib/calendar/run.ts` (5)
- `src/lib/calendar/safe-url.ts` (7)

#### `src/lib/db/` (~14 lines)

- `src/lib/db/migrate.ts` (13)
- `src/lib/db/sync-client.ts` (1)

#### `src/lib/geo/` (~1 lines)

- `src/lib/geo/reverse.ts` (1)

#### `src/lib/social/` (~11 lines)

- `src/lib/social/server.ts` (11)

#### `src/lib/study/` (~90 lines)

- `src/lib/study/agent-job.ts` (15)
- `src/lib/study/extract.ts` (2)
- `src/lib/study/items.ts` (16)
- `src/lib/study/jobs.ts` (1)
- `src/lib/study/library.ts` (20)
- `src/lib/study/ocr.ts` (8)
- `src/lib/study/schedule.ts` (20)
- `src/lib/study/sources.ts` (8)

#### `src/lib/weather/` (~16 lines)

- `src/lib/weather/cwa.ts` (15)
- `src/lib/weather/useWeatherSync.ts` (1)


