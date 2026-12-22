import { describe, expect, it } from "vitest";
import { inlineType } from "./serve";

const b = (s: string | number[]) => Buffer.from(s as never, typeof s === "string" ? "latin1" : undefined);

describe("which uploads open in the page", () => {
  it("opens real PDFs, raster images, audio and text", () => {
    expect(inlineType("application/pdf", b("%PDF-1.7"))).toBe("application/pdf");
    expect(inlineType("image/png", b([0x89, 0x50, 0x4e, 0x47, 0, 0]))).toBe("image/png");
    expect(inlineType("image/jpeg", b([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(inlineType("audio/mpeg", b("ID3"))).toBe("audio/mpeg");
    expect(inlineType("text/markdown", b("# hi"))).toBe("text/plain; charset=utf-8");
    expect(inlineType("TEXT/PLAIN; charset=utf-8", b("x"))).toBe("text/plain; charset=utf-8");
  });
  it("downloads everything that can carry script, and anything that lies about its type", () => {
    for (const t of ["text/html", "application/xhtml+xml", "image/svg+xml", "application/javascript", "text/xml", "application/xml", "text/javascript", "application/octet-stream", ""])
      expect(inlineType(t, b("<script>alert(1)</script>"))).toBeNull();
    expect(inlineType("image/png", b("<html><script>alert(1)</script>"))).toBeNull();
    expect(inlineType("application/pdf", b("<html>"))).toBeNull();
  });
});
