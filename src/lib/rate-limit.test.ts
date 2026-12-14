import { expect, it } from "vitest";
import { rateLimit } from "./rate-limit";

it("allows max hits per window and key, then again once the window has passed", () => {
  const ok = rateLimit(2, 1000);
  expect([ok("a", 0), ok("a", 10), ok("a", 20)]).toEqual([true, true, false]);
  expect(ok("b", 20)).toBe(true);
  expect(ok("a", 1005)).toBe(true);
});
