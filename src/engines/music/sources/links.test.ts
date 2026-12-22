import { describe, expect, it } from "vitest";
import { parseMusicLink } from "./links";

describe("parseMusicLink", () => {
  it("YouTube and YouTube Music videos and playlists", () => {
    expect(parseMusicLink("https://www.youtube.com/watch?v=jfKfPfyJRdk")?.youtube).toEqual({ videoId: "jfKfPfyJRdk", listId: undefined });
    expect(parseMusicLink("youtu.be/jfKfPfyJRdk?t=3")?.youtube?.videoId).toBe("jfKfPfyJRdk");
    expect(parseMusicLink("https://music.youtube.com/watch?v=abcDEF12345&list=RDAMVMabc123")?.youtube).toEqual({ videoId: "abcDEF12345", listId: "RDAMVMabc123" });
    expect(parseMusicLink("https://music.youtube.com/playlist?list=PL1234567890")?.url).toBe("https://www.youtube.com/playlist?list=PL1234567890");
    expect(parseMusicLink("https://www.youtube.com/live/jfKfPfyJRdk")?.youtube?.videoId).toBe("jfKfPfyJRdk");
  });
  it("Spotify, SoundCloud, Apple Music, NetEase", () => {
    expect(parseMusicLink("https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn?si=x")?.platform).toBe("spotify");
    const sc = parseMusicLink("https://soundcloud.com/lofi_girl/sets/chill-beats/");
    expect(sc?.platform).toBe("soundcloud");
    expect(sc?.embedUrl).toContain(encodeURIComponent("https://soundcloud.com/lofi_girl/sets/chill-beats"));
    expect(parseMusicLink("https://music.apple.com/tw/album/abc/123456?i=789")?.embedUrl).toBe("https://embed.music.apple.com/tw/album/abc/123456?i=789");
    expect(parseMusicLink("https://music.163.com/#/song?id=1901371647")?.embedUrl).toContain("type=2&id=1901371647");
    expect(parseMusicLink("https://music.163.com/playlist?id=24381616")?.embedUrl).toContain("type=0&id=24381616");
  });
  it("rejects everything else", () => {
    for (const bad of ["", "hello", "https://example.com/watch?v=jfKfPfyJRdk", "https://www.youtube.com/", "https://music.163.com/#/user?id=1", "javascript:alert(1)"])
      expect(parseMusicLink(bad), bad).toBeNull();
  });
});
