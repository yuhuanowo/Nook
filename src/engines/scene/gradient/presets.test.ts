import { describe, expect, it } from "vitest";
import { GRADIENTS, GRADIENT_PREFIX, getGradient, gradientBrightness, gradientCss, isGradient } from "./presets";
import { allSceneIds, sceneName } from "../sprite/scenes";

describe("generated backdrops", () => {
  it("ids are unique and resolve; unknown ids fall back to the first", () => {
    expect(new Set(GRADIENTS.map((g) => g.id)).size).toBe(GRADIENTS.length);
    for (const g of GRADIENTS) expect(getGradient(GRADIENT_PREFIX + g.id)).toBe(g);
    expect(getGradient("gradient:nope")).toBe(GRADIENTS[0]);
    expect(isGradient("gradient:lava")).toBe(true);
    expect(isGradient("rainy-window")).toBe(false);
  });

  it("brightness: dark presets read dark, the pale one reads bright", () => {
    expect(gradientBrightness(getGradient("gradient:deepsea").colors)).toBeLessThan(0.4);
    expect(gradientBrightness(getGradient("gradient:cotton").colors)).toBeGreaterThan(0.7);
    expect(gradientBrightness(["#000000", "#000000", "#000000", "#000000"])).toBe(0);
    expect(gradientBrightness(["#ffffff", "#ffffff", "#ffffff", "#ffffff"])).toBeCloseTo(1, 2);
  });

  it("pale presets bring dark type", () => {
    for (const g of GRADIENTS) if (gradientBrightness(g.colors) > 0.6) expect(g.ink, g.id).toBeTruthy();
  });

  it("every motion has a still CSS picture", () => {
    for (const m of ["flow", "lava", "bands", "still"] as const) expect(gradientCss(GRADIENTS[0].colors, m)).toMatch(/gradient\(/);
  });

  it("they join the scene list and have names", () => {
    const ids = allSceneIds();
    for (const g of GRADIENTS) expect(ids).toContain(GRADIENT_PREFIX + g.id);
    expect(sceneName("gradient:aurora")).toBe("極光");
  });
});
