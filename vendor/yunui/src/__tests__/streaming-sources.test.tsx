import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StreamingText, siteName } from "../chat/chat-streaming-text";

describe("StreamingText sources", () => {
  it("stacks at most three readable tiles: the site name's initial on a rounded square, one per site", () => {
    const sources = [
      { id: "1", name: "链式法则 - 维基百科", domain: "zh.wikipedia.org" },
      { id: "2", name: "偏导数", domain: "en.wikipedia.org" },
      { id: "3", name: "拉格朗日乘数", domain: "khanacademy.org" },
      { id: "4", name: "稱伴", domain: "example.com" },
      { id: "5", name: "魅", domain: "math.stackexchange.com" },
    ];
    render(<StreamingText content={[{ text: "答案" }]} state="complete" sources={sources} />);
    const toggle = screen.getByRole("button", { name: "5 sources" });
    const tiles = toggle.querySelectorAll("span[aria-hidden]");
    expect(tiles.length).toBe(3);
    expect([...tiles].map((t) => t.textContent)).toEqual(["W", "K", "E"]);
    expect(tiles[0].className).toMatch(/rounded-\[4px\]/);
    expect(tiles[0].className).not.toMatch(/rounded-full/);
    expect(tiles[0].className).toMatch(/text-\[10px\]/);
  });

  it("shows one tile per site, so five pages from one site are one tile", () => {
    const sources = [1, 2, 3, 4, 5].map((i) => ({ id: String(i), name: `頁 ${i}`, domain: "zh.wikipedia.org" }));
    render(<StreamingText content={[{ text: "答案" }]} state="complete" sources={sources} />);
    const tiles = screen.getByRole("button", { name: "5 sources" }).querySelectorAll("span[aria-hidden]");
    expect([...tiles].map((t) => t.textContent)).toEqual(["W"]);
  });

  it("names the site, not the host's first label", () => {
    expect(siteName("zh.wikipedia.org")).toBe("wikipedia");
    expect(siteName("www.example.com")).toBe("example");
    expect(siteName("m.youtube.com")).toBe("youtube");
    expect(siteName("www.ntu.edu.tw")).toBe("ntu");
    expect(siteName("news.bbc.co.uk")).toBe("bbc");
    expect(siteName("https://en.m.wikipedia.org/wiki/X")).toBe("wikipedia");
    expect(siteName("127.0.0.1")).toBe("");
    expect(siteName("127.0.0.1:3000")).toBe("");
    expect(siteName("localhost")).toBe("");
  });

  it("puts a globe in the tile for an address with no site name", () => {
    render(<StreamingText content={[{ text: "答案" }]} state="complete" sources={[{ id: "1", name: "本機頁面", domain: "127.0.0.1" }]} />);
    const tile = screen.getByRole("button", { name: "1 source" }).querySelector("span[aria-hidden]")!;
    expect(tile.textContent).toBe("");
    expect(tile.querySelector("svg")).not.toBeNull();
  });
});
