import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { guessLang } from "./lang";
import { MESSAGES } from "./messages";

const zh = MESSAGES["zh-TW"] as Record<string, unknown>;
const en = MESSAGES.en as Record<string, unknown>;

describe("next-intl messages (ICU)", () => {
  it("plurals and variables, in both languages", () => {
    const m = { n: { one: "{n, plural, one {# source} other {# sources}}", z: "{n, plural, =0 {none} other {#}} left", v: "Hi {name}" } };
    const t = createTranslator({ locale: "en", messages: m, namespace: "n" } as never) as unknown as (k: string, v: object) => string;
    expect(t("one", { n: 1 })).toBe("1 source");
    expect(t("one", { n: 5 })).toBe("5 sources");
    expect(t("z", { n: 0 })).toBe("none left");
    expect(t("v", { name: "Ann" })).toBe("Hi Ann");
    const zhT = createTranslator({ locale: "zh-TW", messages: { n: { s: "{n, plural, other {# 個來源}}" } }, namespace: "n" } as never) as unknown as (k: string, v: object) => string;
    expect(zhT("s", { n: 5 })).toBe("5 個來源");
  });
  it("guesses a fresh device's language from the browser", () => {
    expect(guessLang("zh-TW,zh;q=0.9,en;q=0.8")).toBe("zh-TW");
    expect(guessLang("zh-CN")).toBe("zh-TW");
    expect(guessLang("en-US,en;q=0.9")).toBe("en");
    expect(guessLang("ja-JP")).toBe("en");
    expect(guessLang("")).toBe("zh-TW");
  });
});

/** every leaf: "a.b.c" -> message */
function leaves(tree: unknown, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(tree as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(key, v);
    else for (const [kk, vv] of leaves(v, key)) out.set(kk, vv);
  }
  return out;
}
const PLURAL_WORDS = ["one", "other", "zero", "two", "few", "many"];
/** the {variables} a message uses (a plural's own forms aside) */
const vars = (m: string) => new Set([...m.matchAll(/\{(\w+)(?:,\s*plural,)?/g)].map((x) => x[1]).filter((v) => !PLURAL_WORDS.includes(v)));

describe("messages/*.json", () => {
  const zhLeaves = leaves(zh);
  const enLeaves = leaves(en);
  it("English has exactly the keys Chinese has, with the same variables", () => {
    expect([...enLeaves.keys()].sort()).toEqual([...zhLeaves.keys()].sort());
    for (const [k, m] of zhLeaves) expect([...vars(enLeaves.get(k)!)].sort(), k).toEqual([...vars(m)].sort());
  });
  it("every message is valid ICU (so a stray apostrophe or brace shows up here, not on screen)", () => {
    for (const [lang, set] of [
      ["zh-TW", zh],
      ["en", en],
    ] as const) {
      const t = createTranslator({
        locale: lang,
        messages: set,
        onError: (e: Error) => {
          throw e;
        },
      } as never) as unknown as (k: string, v: object) => string;
      for (const [k, m] of leaves(set)) {
        const v = Object.fromEntries([...vars(m)].map((x) => [x, 1]));
        expect(() => t(k, v), `${lang} ${k}`).not.toThrow();
      }
    }
  });
  it("the English side has no Chinese in it (the language names and the 語言 label aside)", () => {
    for (const [k, m] of enLeaves) {
      const rest = m.replace(/窩 Nook|語言|繁體中文/g, "");
      expect(/[\p{Script=Han}]/u.test(rest), `${k}: ${m}`).toBe(false);
    }
  });
});

/**
 * No new Chinese in code: UI text belongs in src/i18n/messages. Files still waiting for their pass are
 * listed here by name, so the list shrinks as the work goes; remove a line once its file is clean.
 * A line can keep Chinese on purpose with an `i18n: keep` comment on it or the line before; a whole
 * function with `i18n: keep-block` on the line before it.
 */
const ALLOW: string[] = [
  // stays Chinese for now: the admin console (another owner)
  "src/app/admin/",
  "src/features/admin/",
  "src/lib/admin/",
  // the companion's prompts are written in Chinese and carry a per-language line instead (C5, companion pass)
  "src/lib/agent/",
  // ---- not yet extracted (C5 passes still to come) ----
  "src/app/api/admin/companion/settings/route.ts",
  "src/app/api/agent/byok/route.ts",
  "src/app/api/agent/byok/test/route.ts",
  "src/app/api/agent/nudge/route.ts",
  "src/app/api/agent/route.ts",
  "src/app/api/agent/status/route.ts",
  "src/app/api/agent/threads/[id]/fork/route.ts",
  "src/app/api/calendar/events/route.ts",
  "src/app/api/calendar/route.ts",
  "src/app/api/calendar/sync/route.ts",
  "src/app/api/rooms/[code]/route.ts",
  "src/app/api/rooms/route.ts",
  "src/app/api/social/route.ts",
  "src/app/api/study/files/[id]/route.ts",
  "src/app/api/study/files/route.ts",
  "src/app/api/study/items/[id]/attempt/route.ts",
  "src/app/api/study/items/[id]/route.ts",
  "src/app/api/study/mistakes/route.ts",
  "src/app/api/week-card/route.tsx",
  "src/app/manifest.ts",
  "src/app/r/[code]/page.tsx",
  "src/app/spotify-callback/page.tsx",
  "src/app/study/print/[id]/PrintView.tsx",
  "src/app/study/print/[id]/page.tsx",
  "src/engines/audio/chime.ts",
  "src/engines/bridge/derive.ts",
  "src/engines/music/sources/embed.ts",
  "src/engines/music/sources/generative/index.ts",
  "src/engines/music/sources/generative/theory.ts",
  "src/engines/music/sources/links.ts",
  "src/engines/music/sources/spotify.ts",
  "src/engines/music/sources/youtube.ts",
  "src/engines/music/store.ts",
  "src/engines/scene/gradient/presets.ts",
  "src/engines/scene/local.ts",
  "src/engines/scene/sprite/scenes-1041.ts",
  "src/engines/scene/sprite/scenes.ts",
  "src/features/agent/CompanionEmpty.tsx",
  "src/features/agent/CompanionKey.tsx",
  "src/features/agent/CompanionReminders.tsx",
  "src/features/agent/CompanionSettings.tsx",
  "src/features/agent/CompanionSheet.tsx",
  "src/features/agent/CompanionUsage.tsx",
  "src/features/agent/NudgeBubble.tsx",
  "src/features/agent/Turn.tsx",
  "src/features/agent/byok.ts",
  "src/features/agent/chat.ts",
  "src/features/agent/local-router.ts",
  "src/features/agent/observer.ts",
  "src/features/agent/page-tools.ts",
  "src/features/agent/steps.ts",
  "src/features/alarms/AlarmOverlay.tsx",
  "src/features/alarms/AlarmsPane.tsx",
  "src/features/alarms/HomeTools.tsx",
  "src/features/alarms/due.ts",
  "src/features/alarms/useAlarmTicker.ts",
  "src/features/exams/ExamCountdown.tsx",
  "src/features/exams/countdown.ts",
  "src/features/library/Jobs.tsx",
  "src/features/library/Kept.tsx",
  "src/features/library/LibraryPanel.tsx",
  "src/features/library/Quiz.tsx",
  "src/features/library/StudyDoc.tsx",
  "src/features/library/api.ts",
  "src/features/library/items.ts",
  "src/features/mixer/actions.ts",
  "src/features/mixer/sleep.ts",
  "src/features/mixer/sounds.ts",
  "src/features/mixer/useSharedMix.ts",
  "src/features/music/LocalFloat.tsx",
  "src/features/music/MediaFloat.tsx",
  "src/features/music/MiniPlayer.tsx",
  "src/features/music/SpotifyFloat.tsx",
  "src/features/music/SpotifyLibrary.tsx",
  "src/features/music/VolumeRow.tsx",
  "src/features/music/nowPlaying.ts",
  "src/features/music/spotify-auth.ts",
  "src/features/music/spotify-sdk.ts",
  "src/features/room/panels/MusicPanel.tsx",
  "src/features/room/panels/ScenesPanel.tsx",
  "src/features/room/panels/SoundsPanel.tsx",
  "src/features/room/panels/TasksPanel.tsx",
  "src/features/rooms/Social.tsx",
  "src/features/rooms/TogetherPanel.tsx",
  "src/features/rooms/socialStore.ts",
  "src/features/rooms/useRoomConnection.ts",
  "src/features/scene/GradientStage.tsx",
  "src/features/scene/SceneStage.tsx",
  "src/features/scene/SoundSpot.tsx",
  "src/features/scene/WeatherSettings.tsx",
  "src/features/stats/StatsPanel.tsx",
  "src/features/stats/aggregate.ts",
  "src/features/tasks/subjects.tsx",
  "src/features/widgets/WidgetGallery.tsx",
  "src/features/widgets/WidgetLayer.tsx",
  "src/features/widgets/kit.tsx",
  "src/features/widgets/parts.tsx",
  "src/features/widgets/w-more.tsx",
  "src/features/widgets/w-room.tsx",
  "src/features/widgets/w-study.tsx",
  "src/features/widgets/w-time.tsx",
  "src/features/widgets/widgets.tsx",
  "src/instrumentation.ts",
  "src/lib/DateField.tsx",
  "src/lib/auth/server.ts",
  "src/lib/calendar/caldav.ts",
  "src/lib/calendar/engine.ts",
  "src/lib/calendar/google.ts",
  "src/lib/calendar/run.ts",
  "src/lib/calendar/safe-url.ts",
  "src/lib/db/migrate.ts",
  "src/lib/db/sync-client.ts",
  "src/lib/geo/reverse.ts",
  "src/lib/social/server.ts",
  "src/lib/study/agent-job.ts",
  "src/lib/study/extract.ts",
  "src/lib/study/items.ts",
  "src/lib/study/jobs.ts",
  "src/lib/study/library.ts",
  "src/lib/study/ocr.ts",
  "src/lib/study/schedule.ts",
  "src/lib/study/sources.ts",
  "src/lib/weather/cwa.ts",
  "src/lib/weather/useWeatherSync.ts",
];

const ROOT = join(__dirname, "..", "..");
function walk(dir: string, out: string[] = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|int\.test)\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}
function hanLines(src: string): number[] {
  const lines = src.split("\n");
  const hits: number[] = [];
  let inBlock = false;
  let keepBlock = false;
  for (let i = 0; i < lines.length; i++) {
    let l = lines[i];
    if (keepBlock) {
      if (/^\}/.test(l)) keepBlock = false;
      continue;
    }
    if (/i18n: keep-block/.test(l)) {
      keepBlock = true;
      continue;
    }
    if (/i18n: keep/.test(l) || /i18n: keep/.test(lines[i - 1] ?? "")) continue;
    if (inBlock) {
      const end = l.indexOf("*/");
      if (end < 0) continue;
      l = l.slice(end + 2);
      inBlock = false;
    }
    l = l.replace(/\{?\/\*.*?\*\/\}?/g, "");
    const open = l.indexOf("/*");
    if (open >= 0) {
      inBlock = true;
      l = l.slice(0, open);
    }
    l = l.replace(/(^|[^:])\/\/.*$/, "$1");
    if (/[\p{Script=Han}]/u.test(l)) hits.push(i + 1);
  }
  return hits;
}

describe("no Chinese outside the catalog", () => {
  it("every file is extracted or listed in ALLOW", () => {
    const bad: string[] = [];
    for (const f of walk(join(ROOT, "src"))) {
      const rel = relative(ROOT, f).replaceAll("\\", "/");
      if (rel.startsWith("src/i18n/messages/") || ALLOW.some((a) => (a.endsWith("/") ? rel.startsWith(a) : rel === a))) continue;
      const hits = hanLines(readFileSync(f, "utf8"));
      if (hits.length) bad.push(`${rel}:${hits.slice(0, 5).join(",")}`);
    }
    expect(bad).toEqual([]);
  });
});

describe("the ALLOW list stays honest", () => {
  it("every file on it still has Chinese in it (once a file is clean, take it off)", () => {
    const stale = ALLOW.filter((a) => !a.endsWith("/")).filter((a) => !hanLines(readFileSync(join(ROOT, a), "utf8")).length);
    expect(stale).toEqual([]);
  });
});
