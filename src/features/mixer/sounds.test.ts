import { tr } from "@/i18n/translator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SOUND_IDS } from "../../engines/bridge/types";
import { BUILTIN_PRESETS, SOUND_META, decodeMix, encodeMix, shareUrl } from "./sounds";

describe("SOUND_META", () => {
  it("has an entry with a name and icon for every SOUND_IDS entry", () => {
    for (const id of SOUND_IDS) {
      expect(SOUND_META[id], id).toBeDefined();
      expect(tr("mixer")(`sounds.${id}`).length, id).toBeGreaterThan(0);
      expect(SOUND_META[id].icon, id).toBeTruthy();
    }
  });

  it("has no entries beyond SOUND_IDS", () => {
    expect(Object.keys(SOUND_META).sort()).toEqual([...SOUND_IDS].sort());
  });
});

describe("encodeMix", () => {
  it("writes id-percent pairs joined by underscores", () => {
    expect(encodeMix({ rain: 0.55, fire: 0.2 })).toBe("rain-55_fire-20");
  });

  it("rounds to whole percents", () => {
    expect(encodeMix({ white: 0.456 })).toBe("white-46");
  });

  it("drops silent tracks (volume 0 or nearly 0)", () => {
    expect(encodeMix({ rain: 0, fire: 0.004, wind: 0.3 })).toBe("wind-30");
  });

  it("returns an empty string for an empty or all-silent mix", () => {
    expect(encodeMix({})).toBe("");
    expect(encodeMix({ rain: 0 })).toBe("");
  });

  it("drops keys that are not sounds", () => {
    const mix = { rain: 0.5, bogus: 0.9 } as unknown as Parameters<typeof encodeMix>[0];
    expect(encodeMix(mix)).toBe("rain-50");
  });
});

describe("decodeMix", () => {
  it("reads id-percent pairs into 0..1 volumes", () => {
    expect(decodeMix("rain-55_fire-20")).toEqual({ rain: 0.55, fire: 0.2 });
  });

  it("round-trips through encodeMix", () => {
    const mix = { rain: 0.6, thunder: 0.15, pages: 0.15, fire: 0.15 };
    const decoded = decodeMix(encodeMix(mix))!;
    for (const [id, v] of Object.entries(mix)) {
      expect(decoded[id as keyof typeof decoded]).toBeCloseTo(v as number, 2);
    }
    expect(Object.keys(decoded).sort()).toEqual(Object.keys(mix).sort());
  });

  it("round-trips every built-in preset", () => {
    for (const p of BUILTIN_PRESETS) {
      const decoded = decodeMix(encodeMix(p.mix))!;
      expect(Object.keys(decoded).sort(), p.id).toEqual(Object.keys(p.mix).sort());
    }
  });

  it("clamps percentages into 0..1", () => {
    expect(decodeMix("rain-250_fire--40")).toEqual({ rain: 1, fire: 0 });
  });

  it("skips unknown sounds but keeps the valid ones", () => {
    expect(decodeMix("nope-50_rain-10")).toEqual({ rain: 0.1 });
  });

  it("rejects garbage", () => {
    expect(decodeMix("")).toBeNull();
    expect(decodeMix("hello")).toBeNull();
    expect(decodeMix("rain")).toBeNull(); // no percent
    expect(decodeMix("rain-abc")).toBeNull();
    expect(decodeMix("rain-Infinity")).toBeNull();
    expect(decodeMix("nope-50")).toBeNull();
    expect(decodeMix("____")).toBeNull();
  });

  // regression: `id in SOUND_META` used to match prototype names ("constructor-50")
  it("does not accept Object.prototype names as sounds", () => {
    expect(decodeMix("constructor-50")).toBeNull();
  });
});

describe("shareUrl", () => {
  const realWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    (globalThis as { window?: unknown }).window = {
      location: { href: "https://nook.example/mixer?tab=sounds&x=1#top" },
    };
  });

  afterEach(() => {
    if (realWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = realWindow;
  });

  it("puts the encoded mix in ?mix= and clears other params and the hash", () => {
    const url = new URL(shareUrl({ rain: 0.55, fire: 0.2 }));
    expect(url.origin + url.pathname).toBe("https://nook.example/mixer");
    expect(url.searchParams.get("mix")).toBe("rain-55_fire-20");
    expect(url.searchParams.has("tab")).toBe(false);
    expect(url.searchParams.has("x")).toBe(false);
    expect(url.hash).toBe("");
  });

  it("the shared link decodes back to the same mix", () => {
    const mix = { cafe: 0.6, keyboard: 0.15 };
    const url = new URL(shareUrl(mix));
    expect(decodeMix(url.searchParams.get("mix")!)).toEqual({ cafe: 0.6, keyboard: 0.15 });
  });
});
