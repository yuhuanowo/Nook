import { describe, expect, it } from "vitest";
import { PackSchema, SceneDefSchema } from "./schema.ts";
import { sceneDef } from "./test-fixtures.ts";

const ok = (o: unknown) => SceneDefSchema.safeParse(o);
const why = (o: unknown) => {
  const r = ok(o);
  return r.success ? "ok" : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" | ");
};

describe("the pack format", () => {
  it("takes a complete scene", () => {
    expect(ok(sceneDef()).success).toBe(true);
    expect(PackSchema.safeParse({ format: 1, name: "n", scenes: [sceneDef()] }).success).toBe(true);
  });

  it("is strict: nothing it doesn't know", () => {
    expect(ok({ ...sceneDef(), script: "alert(1)" }).success).toBe(false);
    expect(ok(sceneDef("a-b", { credit: { author: "x", url: "https://e.com", extra: 1 } })).success).toBe(false);
    expect(PackSchema.safeParse({ format: 2, name: "n", scenes: [sceneDef()] }).success).toBe(false);
    expect(PackSchema.safeParse({ format: 1, name: "n", scenes: [] }).success).toBe(false);
  });

  it("wants every text in both languages", () => {
    expect(ok(sceneDef("a-b", { names: { "zh-TW": "只有中文" } })).success).toBe(false);
    expect(ok(sceneDef("a-b", { names: { "zh-TW": " ", en: "x" } })).success).toBe(false);
  });

  it("keeps ids to lowercase slugs", () => {
    for (const id of ["Upper", "a b", "a_b", "../x", "x:y", "-a", "a-", "a--b", "x".repeat(41), "a"]) expect(ok(sceneDef(id)).success, id).toBe(false);
    for (const id of ["night-highway", "ab", "a1-b2"]) expect(ok(sceneDef(id)).success, id).toBe(true);
  });

  it("keeps file paths inside the pack, as png or webp, never a URL or an SVG", () => {
    const layer = (src: string) => sceneDef("a-b", { layers: [{ id: "bg", src, kind: "loop" }] });
    for (const src of [
      "../x.png",
      "/x.png",
      "a/../x.png",
      "a//x.png",
      "https://evil.example/x.png",
      "//evil.example/x.png",
      "data:image/png;base64,AAAA",
      "x.svg",
      "x.gif",
      "x.png.svg",
      "x",
      "a\\x.png",
      ".hidden.png",
    ]) {
      expect(ok(layer(src)).success, src).toBe(false);
    }
    for (const src of ["x.png", "a/b-c_d.webp", "A/B.PNG"]) expect(ok(layer(src)).success, src).toBe(true);
    expect(ok(sceneDef("a-b", { thumb: "https://x.example/t.png" })).success).toBe(false);
  });

  it("checks numbers and positions", () => {
    expect(why(sceneDef("a-b", { frameMs: 5 }))).toContain("frameMs");
    expect(why(sceneDef("a-b", { dim: 0.9 }))).toContain("dim");
    expect(why(sceneDef("a-b", { loop: [0, 9] }))).toContain("loop");
    expect(why(sceneDef("a-b", { loop: [3, 1] }))).toContain("loop");
    expect(why(sceneDef("a-b", { thunder: [0, 9] }))).toContain("thunder");
    expect(why(sceneDef("a-b", { columns: 9 }))).toContain("columns");
    expect(why(sceneDef("a-b", { focus: { x: 99, y: 1 } }))).toContain("focus");
    expect(why(sceneDef("a-b", { presence: [{ x: 1, y: 99 }] }))).toContain("presence");
    expect(why(sceneDef("a-b", { light: "red" }))).toContain("light");
    expect(why(sceneDef("a-b", { glows: [{ x: 1, y: 1, r: 5, color: "1,2,url(x)", strength: 1 }] }))).toContain("glows");
  });

  it("ties a sound to the sound action and refuses duplicates", () => {
    const spot = (o: object) => sceneDef("a-b", { hotspots: [{ id: "s", x: 1, y: 1, label: { "zh-TW": "x", en: "x" }, action: "sound", ...o }] });
    expect(why(spot({}))).toContain("sound");
    expect(why(spot({ action: "lamp", sound: "rain" }))).toContain("sound");
    expect(ok(spot({ sound: "rain" })).success).toBe(true);
    const two = { id: "s", x: 1, y: 1, label: { "zh-TW": "x", en: "x" }, action: "lamp" };
    expect(why(sceneDef("a-b", { hotspots: [two, two] }))).toContain("ids repeat");
  });

  it("takes only an https link for the credit", () => {
    for (const url of ["http://e.com", "javascript:alert(1)", "https://a b.com", "ftp://e.com"]) expect(ok(sceneDef("a-b", { credit: { author: "x", url } })).success, url).toBe(false);
  });
});
