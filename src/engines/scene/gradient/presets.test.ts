import { describe, expect, it } from "vitest";
import { GRADIENTS, GRADIENT_PREFIX, getGradient, gradientBrightness, hexToOklab, isGradient } from "./presets";
import { fragmentFor } from "./shaders";
import { allSceneIds, sceneName } from "../sprite/scenes";

describe("generated backdrops", () => {
  it("ids are unique and resolve; unknown ids fall back to the first", () => {
    expect(new Set(GRADIENTS.map((g) => g.id)).size).toBe(GRADIENTS.length);
    for (const g of GRADIENTS) expect(getGradient(GRADIENT_PREFIX + g.id)).toBe(g);
    expect(getGradient("gradient:nope")).toBe(GRADIENTS[0]);
    expect(isGradient("gradient:lava")).toBe(true);
    expect(isGradient("rainy-window")).toBe(false);
  });

  it("OKLab: white is L=1, black is L=0, greys have no hue", () => {
    expect(hexToOklab("#ffffff")[0]).toBeCloseTo(1, 3);
    expect(hexToOklab("#000000")[0]).toBeCloseTo(0, 5);
    const g = hexToOklab("#808080");
    expect(Math.abs(g[1]) + Math.abs(g[2])).toBeLessThan(1e-3);
  });

  it("brightness guess: the deep sea reads dark, cotton reads pale (and pale ones bring dark type)", () => {
    expect(gradientBrightness(getGradient("gradient:deepsea").palette)).toBeLessThan(0.45);
    expect(gradientBrightness(getGradient("gradient:cotton").palette)).toBeGreaterThan(0.75);
    for (const g of GRADIENTS) if (gradientBrightness(g.palette) > 0.7) expect(g.ink, g.id).toBeTruthy();
  });

  it("every preset has a shader and a still CSS picture", () => {
    for (const g of GRADIENTS) {
      expect(fragmentFor(g.shader)).toMatch(/void main\(\)/);
      expect(g.css).toMatch(/gradient\(/);
      expect(g.palette).toHaveLength(6);
    }
  });

  it("they join the scene list and have names", () => {
    const ids = allSceneIds();
    for (const g of GRADIENTS) expect(ids).toContain(GRADIENT_PREFIX + g.id);
    expect(sceneName("gradient:aurora")).toBe("極光");
  });
});
