import { describe, expect, it } from "vitest";
import { detectLevel, pixelRatioFor } from "./quality";

describe("畫面品質", () => {
  it("guesses from the machine: a software renderer or no WebGL is low whatever else it has", () => {
    expect(detectLevel({ renderer: null })).toBe("low");
    expect(detectLevel({ renderer: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))", cores: 16, memoryGb: 32 })).toBe("low");
    expect(detectLevel({ renderer: "llvmpipe (LLVM 15.0.7, 256 bits)", cores: 8 })).toBe("low");
    expect(detectLevel({ renderer: "Apple M2", cores: 8, memoryGb: 8 })).toBe("high");
    expect(detectLevel({ renderer: "Intel(R) UHD Graphics 600", cores: 4, memoryGb: 4 })).toBe("medium");
    expect(detectLevel({ renderer: "Mali-G52", cores: 2, memoryGb: 2 })).toBe("low");
  });
  it("a full-screen canvas gets fewer device pixels on a lower level", () => {
    expect(pixelRatioFor("high", 3)).toBe(3);
    expect(pixelRatioFor("medium", 3)).toBe(1.5);
    expect(pixelRatioFor("medium", 1)).toBe(1);
    expect(pixelRatioFor("low", 2)).toBe(1);
  });
});
