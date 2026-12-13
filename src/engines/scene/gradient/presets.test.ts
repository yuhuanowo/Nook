import { beforeAll, describe, expect, it } from "vitest";
import { useRoomPrefs } from "@/features/room/store";
import { GRADIENTS, GRADIENT_PREFIX, getGradient, gradientBrightness, gradientCss, hexToOklab, isGradient, migrateSceneId, mixColors, oklabToHex } from "./presets";
import { allSceneIds, sceneName } from "../sprite/scenes";

describe("generated backdrops (abstract colour fields)", () => {
  // the names are read in the room's language; these cases are the Chinese ones
  beforeAll(() => useRoomPrefs.setState({ lang: "zh-TW" }));
  it("ids are unique and resolve; unknown ids fall back to the first", () => {
    expect(new Set(GRADIENTS.map((g) => g.id)).size).toBe(GRADIENTS.length);
    for (const g of GRADIENTS) expect(getGradient(GRADIENT_PREFIX + g.id)).toBe(g);
    expect(getGradient("gradient:nope")).toBe(GRADIENTS[0]);
    expect(isGradient("gradient:lava")).toBe(true);
    expect(isGradient("rainy-window")).toBe(false);
  });

  it("a saved choice of a removed preset moves to the closest mood", () => {
    expect(migrateSceneId("gradient:silk")).toBe("gradient:aurora");
    expect(migrateSceneId("gradient:matcha")).toBe("gradient:aurora");
    expect(migrateSceneId("gradient:rainglass")).toBe("gradient:nightfog");
    expect(getGradient("gradient:rainglass").id).toBe("nightfog");
    expect(migrateSceneId("gradient:dusk")).toBe("gradient:dusk");
    expect(migrateSceneId("rainy-window")).toBe("rainy-window");
  });

  it("OKLab round-trips and mixes", () => {
    expect(hexToOklab("#ffffff")[0]).toBeCloseTo(1, 3);
    expect(hexToOklab("#000000")[0]).toBeCloseTo(0, 5);
    for (const c of ["#ff6f2c", "#17b88c", "#9d8cff", "#808080"]) expect(oklabToHex(hexToOklab(c))).toBe(c);
    expect(mixColors(["#000000"], ["#ffffff"], 0)).toEqual(["#000000"]);
    expect(mixColors(["#000000"], ["#ffffff"], 1)).toEqual(["#ffffff"]);
  });

  it("brightness guess: deep sea dark, cotton pale (pale ones bring dark type); night colours match in count", () => {
    expect(gradientBrightness(getGradient("gradient:deepsea").colors)).toBeLessThan(0.5);
    expect(gradientBrightness(getGradient("gradient:cotton").colors)).toBeGreaterThan(0.8);
    for (const g of GRADIENTS) {
      if (gradientBrightness(g.colors) > 0.75) expect(g.ink, g.id).toBeTruthy();
      if (g.family === "soft" && g.night) expect(g.night).toHaveLength(g.colors.length);
      expect(g.colors.length).toBeGreaterThanOrEqual(4);
      expect(gradientCss(g.colors)).toMatch(/radial-gradient\(/);
    }
  });

  it("two families: 柔光 (Paper) and 流動 (v1's flow, four colours each)", () => {
    expect(GRADIENTS.filter((g) => g.family === "soft")).toHaveLength(8);
    const flow = GRADIENTS.filter((g) => g.family === "flow");
    expect(flow.map((g) => g.id)).toEqual(["flow-thermal", "flow-cotton", "flow-deepsea", "flow-accent"]);
    for (const g of flow) expect(g.colors).toHaveLength(4);
    expect(new Set(GRADIENTS.map((g) => g.name)).size).toBe(GRADIENTS.length);
  });

  it("they join the scene list and have names", () => {
    const ids = allSceneIds();
    for (const g of GRADIENTS) expect(ids).toContain(GRADIENT_PREFIX + g.id);
    expect(sceneName("gradient:aurora")).toBe("極光");
  });
});
