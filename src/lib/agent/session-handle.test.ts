import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { signSession, verifySession } from "./session";

afterEach(() => vi.unstubAllEnvs());

describe("signed-out session handles", () => {
  it("round-trip with the secret, and a tampered one is refused", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "a-real-secret-for-this-test");
    const h = signSession("0b9f6c1e-1111-4222-8333-444455556666");
    expect(verifySession(h)).toBe("0b9f6c1e-1111-4222-8333-444455556666");
    expect(verifySession(h.replace(/.$/, (c) => (c === "A" ? "B" : "A")))).toBeNull();
    expect(verifySession("someone-else.xxxx")).toBeNull();
  });

  it("never falls back to a built-in secret in production", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "");
    vi.stubEnv("NOOK_AGENT_SECRET", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => signSession("abc")).toThrow(/BETTER_AUTH_SECRET/);
    expect(() => verifySession("abc.def")).toThrow(/BETTER_AUTH_SECRET/);
  });

  it("uses the dev secret outside production (so local dev works without setup)", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "");
    vi.stubEnv("NOOK_AGENT_SECRET", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(verifySession(signSession("abcdefgh"))).toBe("abcdefgh");
  });
});
