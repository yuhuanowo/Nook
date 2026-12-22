import { describe, expect, it, vi } from "vitest";
import { uuid } from "./uuid";

describe("uuid", () => {
  it("falls back when randomUUID is missing (insecure context)", () => {
    const spy = vi.spyOn(crypto, "randomUUID").mockImplementation(undefined as never);
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    const id = uuid();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    spy.mockRestore();
  });
});
