import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clockNow, clockOffset, resetNetworkTime, syncNetworkTime } from "./clock";

describe("clock", () => {
  beforeEach(() => {
    resetNetworkTime();
  });

  afterEach(() => {
    resetNetworkTime();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("clockNow equals Date.now() by default", () => {
    const fixed = 1_800_000_000_000;
    vi.spyOn(Date, "now").mockReturnValue(fixed);
    expect(clockOffset()).toBe(0);
    expect(clockNow()).toBe(fixed);
  });

  it("syncNetworkTime sets the offset to server time minus the request midpoint", async () => {
    const times = [1_000_000, 1_000_200]; // t0, t1 → midpoint 1_000_100
    vi.spyOn(Date, "now").mockImplementation(() => times.shift() ?? 1_000_200);
    const fetchMock = vi.fn(async () => ({ json: async () => ({ now: 1_005_000 }) }));
    vi.stubGlobal("fetch", fetchMock);

    const offset = await syncNetworkTime();

    expect(fetchMock).toHaveBeenCalledWith("/api/time", { cache: "no-store" });
    expect(offset).toBe(1_005_000 - 1_000_100);
    expect(clockOffset()).toBe(offset);
  });

  it("clockNow applies the measured offset to the device clock", async () => {
    vi.spyOn(Date, "now").mockReturnValue(2_000_000);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ json: async () => ({ now: 2_000_500 }) })),
    );
    // the midpoint equals the device time here, so the offset is exactly +500
    await syncNetworkTime();
    expect(clockNow()).toBe(2_000_000 + 500);
  });

  it("a failing fetch returns null and keeps the previous offset", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ json: async () => ({ now: 1_300 }) })),
    );
    expect(await syncNetworkTime()).toBe(300);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("offline"))),
    );
    expect(await syncNetworkTime()).toBeNull();
    expect(clockOffset()).toBe(300);
  });

  it("a malformed response also returns null and keeps the offset", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        json: async () => {
          throw new SyntaxError("bad json");
        },
      })),
    );
    expect(await syncNetworkTime()).toBeNull();
    expect(clockOffset()).toBe(0);
  });

  it("resetNetworkTime returns the offset to 0", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ json: async () => ({ now: 5_000 }) })),
    );
    await syncNetworkTime();
    expect(clockOffset()).not.toBe(0);
    resetNetworkTime();
    expect(clockOffset()).toBe(0);
    expect(clockNow()).toBe(1_000);
  });
});
