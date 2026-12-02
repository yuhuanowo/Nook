import { describe, expect, it } from "vitest";
import { parseSpotifyUrl } from "./spotify";

describe("parseSpotifyUrl", () => {
  it("parses share urls and uris", () => {
    expect(parseSpotifyUrl("https://open.spotify.com/playlist/37i9dQZF1DX8Uebhn9wzrS?si=abc")?.embedUrl).toContain(
      "/embed/playlist/37i9dQZF1DX8Uebhn9wzrS",
    );
    expect(parseSpotifyUrl("spotify:album:abc123")?.kind).toBe("album");
    expect(parseSpotifyUrl("https://example.com/x")).toBeNull();
  });
});
