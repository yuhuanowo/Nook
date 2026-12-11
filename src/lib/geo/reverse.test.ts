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
