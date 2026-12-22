import { describe, expect, it } from "vitest";
import { placeName } from "./reverse";

describe("placeName", () => {
  it("city and district, joined without a space in Chinese", () => {
    expect(placeName({ address: { city: "桃園市", suburb: "中壢區", country: "臺灣" } })).toBe("桃園市中壢區");
  });
  it("Taiwan: the 區 (town), not the 里 (suburb)", () => expect(placeName({ address: { hamlet: "馬寮", suburb: "北安里", town: "平鎮區", city: "桃園市" } })).toBe("桃園市平鎮區"));
  it("a county with a town", () => expect(placeName({ address: { county: "新竹縣", town: "竹北市" } })).toBe("新竹縣竹北市"));
  it("other languages with a space", () => expect(placeName({ address: { city: "Tokyo", city_district: "Shinjuku" } })).toBe("Tokyo Shinjuku"));
  it("only a country when that's all there is", () => expect(placeName({ address: { country: "Japan" } })).toBe("Japan"));
  it("nothing usable", () => expect(placeName({ error: "Unable to geocode" })).toBeNull());
});

describe("userAgent", () => {
  it("names the deployment's own address, and nothing of anyone else's", async () => {
    const { userAgent } = await import("./reverse");
    expect(userAgent({ BETTER_AUTH_URL: "https://nook.example.com/x" })).toBe("Nook study room (https://nook.example.com)");
    expect(userAgent({ NEXT_PUBLIC_APP_URL: "https://study.example.org" })).toBe("Nook study room (https://study.example.org)");
    expect(userAgent({ BETTER_AUTH_URL: "http://localhost:3000" })).toBe("Nook study room (self-hosted)");
    expect(userAgent({})).toBe("Nook study room (self-hosted)");
    expect(userAgent({ BETTER_AUTH_URL: "nonsense" })).toBe("Nook study room (self-hosted)");
  });
});
