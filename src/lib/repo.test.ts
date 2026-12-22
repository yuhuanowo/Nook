import { describe, expect, it } from "vitest";
import { REPO_URL, sourceUrl } from "./repo";

describe("sourceUrl (About → source, AGPL §13)", () => {
  it("is the upstream repo unless the site names its own", () => {
    expect(sourceUrl(undefined)).toBe(REPO_URL);
    expect(sourceUrl("  ")).toBe(REPO_URL);
  });
  it("uses the site's fork", () => {
    expect(sourceUrl(" https://git.example.edu/nook ")).toBe("https://git.example.edu/nook");
  });
  it("ignores anything that isn't an http(s) address", () => {
    expect(sourceUrl("javascript:alert(1)")).toBe(REPO_URL);
    expect(sourceUrl("not a url")).toBe(REPO_URL);
  });
});
