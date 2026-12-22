import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { searchPlaces } from "./search";

afterEach(() => vi.unstubAllGlobals());

describe("place search", () => {
  it("tries the name as typed, then with 市, then 臺/台 swapped, and keeps only what the page needs", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const name = new URL(url).searchParams.get("name")!;
      asked.push(name);
      const results = name === "臺北市" ? [{ id: 1, name: "臺北市", latitude: 25, longitude: 121.5, country: "台灣", population: 2_600_000, timezone: "Asia/Taipei" }] : undefined;
      return new Response(JSON.stringify({ results }));
    });
    const hits = await searchPlaces("台北");
    expect(asked).toEqual(["台北", "台北市", "臺北市"]);
    expect(hits).toEqual([{ id: 1, name: "臺北市", latitude: 25, longitude: 121.5, country: "台灣", admin1: undefined }]);
  });

  it("says so when the geocoder fails, instead of answering 'no such place'", async () => {
    vi.stubGlobal("fetch", async () => new Response("busy", { status: 503 }));
    await expect(searchPlaces("Paris")).rejects.toThrow(/HTTP 503/);
  });
});
