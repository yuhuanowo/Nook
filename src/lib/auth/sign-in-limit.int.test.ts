/**
 * Against the real database, without mail: password sign-in limits.
 *   set -a; . ./.env.local; set +a; pnpm vitest run sign-in-limit
 * Wrong passwords lock that address for a while (whoever asks, from wherever); right ones never count; the visitor's
 * address comes from lib/http/client-ip, so a made-up X-Forwarded-For entry doesn't buy a fresh budget.
 */
import { randomUUID } from "node:crypto";
import { like } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/mail", () => ({ mailEnabled: () => false, sendMail: async () => {} }));

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("password sign-in limits (real database)", () => {
  process.env.BETTER_AUTH_SECRET ||= "test-secret-test-secret-test-secret";
  process.env.BETTER_AUTH_URL ||= "http://localhost:3000";
  const base = process.env.BETTER_AUTH_URL!;
  const tag = randomUUID().slice(0, 8);
  const mail = (n: string) => `${n}-${tag}@example.com`;
  const auth = async () => (await import("./server")).getAuth();
  const call = async (path: string, body: unknown, xff: string) =>
    (await auth()).handler(
      new Request(`${base}/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: base, "x-forwarded-for": xff },
        body: JSON.stringify(body),
      }),
    );

  afterAll(async () => {
    const { user } = await import("@/lib/db/schema");
    const db = (await import("@/lib/db/server")).getServerDb();
    await db.delete(user).where(like(user.email, `%-${tag}@example.com`));
  });

  it("ten wrong passwords lock the address, even for the right one and from elsewhere; another address is untouched", async () => {
    const victim = mail("victim");
    const other = mail("other");
    for (const e of [victim, other]) expect((await call("/sign-up/email", { email: e, password: "right-password-1", name: "x" }, `198.51.100.${e === victim ? 1 : 2}`)).status).toBe(200);
    const codes: number[] = [];
    // each guess from a different made-up address in front of the real one (the proxy appends the real one last)
    for (let i = 0; i < 11; i++) codes.push((await call("/sign-in/email", { email: victim, password: `guess-${i}` }, `203.0.113.${i}, 198.51.100.7`)).status);
    expect(codes.slice(0, 10).every((c) => c === 401)).toBe(true);
    expect(codes[10]).toBe(429);
    expect((await call("/sign-in/email", { email: victim, password: "right-password-1" }, "198.51.100.99")).status).toBe(429);
    expect((await call("/sign-in/email", { email: other, password: "right-password-1" }, "198.51.100.7")).status).toBe(200);
  });

  it("signing in again and again with the right password is never limited by the address", async () => {
    const e = mail("regular");
    expect((await call("/sign-up/email", { email: e, password: "right-password-1", name: "x" }, "198.51.100.20")).status).toBe(200);
    const codes: number[] = [];
    for (let i = 0; i < 15; i++) codes.push((await call("/sign-in/email", { email: e, password: "right-password-1" }, `198.51.100.${30 + i}`)).status);
    expect(codes.every((c) => c === 200)).toBe(true);
  });
});
