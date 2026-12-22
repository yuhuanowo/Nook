/**
 * Against the real database, with mail "configured" (the sender is replaced by a list):
 *   set -a; . ./.env.local; set +a; pnpm vitest run mail.int
 * Verification mails at sign-up, the listed-admin rule that goes with them, and the password reset link.
 */
import { randomUUID } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sent = vi.hoisted(() => [] as { to: string; subject: string; text: string }[]);
vi.mock("@/lib/mail", () => ({ mailEnabled: () => true, sendMail: async (m: { to: string; subject: string; text: string }) => void sent.push(m) }));

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("sign-up verification, listed admins and password reset, with mail (real database)", () => {
  process.env.BETTER_AUTH_SECRET ||= "test-secret-test-secret-test-secret";
  process.env.BETTER_AUTH_URL ||= "http://localhost:3000";
  const base = process.env.BETTER_AUTH_URL!;
  const tag = randomUUID().slice(0, 8);
  const mail = (n: string) => `${n}-${tag}@example.com`;
  const listed = mail("boss");

  const auth = async () => (await import("./server")).getAuth();
  const s = () => import("@/lib/db/schema");
  const db = async () => (await import("@/lib/db/server")).getServerDb();
  const call = async (path: string, body?: unknown, ip = "10.0.0.1") =>
    (await auth()).handler(
      new Request(`${base}/api/auth${path}`, {
        method: body ? "POST" : "GET",
        headers: { "content-type": "application/json", origin: base, "x-forwarded-for": ip },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "manual",
      }),
    );
  const userRow = async (email: string) =>
    (
      await (
        await db()
      )
        .select()
        .from((await s()).user)
        .where(eq((await s()).user.email, email))
    )[0];
  const link = (to: string) => /https?:\/\/\S+/.exec(sent.filter((m) => m.to === to).at(-1)?.text ?? "")?.[0] ?? "";

  beforeAll(() => {
    process.env.NOOK_ADMIN_EMAILS = listed;
  });
  afterAll(async () => {
    const { user } = await s();
    await (await db()).delete(user).where(like(user.email, `%-${tag}@example.com`));
  });

  it("allows signing up a listed address, mails the address, and grants nothing until it is confirmed", async () => {
    const { isAdmin } = await import("./admin");
    expect((await call("/sign-up/email", { email: listed, password: "attacker-pass-1", name: "x", callbackURL: "/" })).status).toBe(200);
    const u = await userRow(listed);
    expect(u.emailVerified).toBe(false);
    expect(isAdmin(u)).toBe(false);
    expect(sent.at(-1)).toMatchObject({ to: listed });
    expect(link(listed)).toContain("/api/auth/verify-email?token=");
  });

  it("confirming a listed address drops the password chosen at sign-up and its sessions, so only the inbox's owner gets in", async () => {
    const { isAdmin } = await import("./admin");
    const { account, session } = await s();
    const u = await userRow(listed);
    const before = await (await db()).select().from(session).where(eq(session.userId, u.id));
    expect(before.length).toBeGreaterThan(0);
    expect((await call(new URL(link(listed)).pathname.replace("/api/auth", "") + new URL(link(listed)).search)).status).toBeLessThan(400);
    const after = await userRow(listed);
    expect(after.emailVerified).toBe(true);
    expect(isAdmin(after)).toBe(true); // verified and listed: the owner of that address
    expect(await (await db()).select().from(account).where(eq(account.userId, u.id))).toEqual([]);
    const now = await (await db()).select().from(session).where(eq(session.userId, u.id));
    expect(now.map((x) => x.id).filter((id) => before.some((b) => b.id === id))).toEqual([]);
    expect((await call("/sign-in/email", { email: listed, password: "attacker-pass-1" })).status).toBe(401);
  });

  it("confirming an ordinary address keeps its password", async () => {
    const e = mail("plain");
    await call("/sign-up/email", { email: e, password: "ordinary-pass-1", name: "p", callbackURL: "/" });
    const l = new URL(link(e));
    await call(l.pathname.replace("/api/auth", "") + l.search);
    expect((await userRow(e)).emailVerified).toBe(true);
    expect((await call("/sign-in/email", { email: e, password: "ordinary-pass-1" })).status).toBe(200);
  });

  it("a reset link is mailed only to an existing address, answers alike for both, works once for one hour, and signs everything out", async () => {
    const e = mail("forgot");
    await call("/sign-up/email", { email: e, password: "old-password-1", name: "f", callbackURL: "/" });
    const u = await userRow(e);
    const { session, verification } = await s();
    expect((await (await db()).select().from(session).where(eq(session.userId, u.id))).length).toBeGreaterThan(0);

    const mailsBefore = sent.length;
    const unknown = await call("/request-password-reset", { email: mail("nobody"), redirectTo: "/reset-password" });
    const known = await call("/request-password-reset", { email: e, redirectTo: "/reset-password" });
    expect(unknown.status).toBe(known.status);
    expect(await unknown.json()).toEqual(await known.json());
    await new Promise((r) => setTimeout(r, 100));
    expect(sent.slice(mailsBefore).map((m) => m.to)).toEqual([e]);

    const reset = new URL(link(e));
    expect(reset.pathname).toBe("/reset-password");
    const token = reset.searchParams.get("token")!;
    const [row] = await (
      await db()
    )
      .select()
      .from(verification)
      .where(like(verification.identifier, `%${token}`));
    expect(row.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(3_600_000);
    expect(row.expiresAt.getTime() - Date.now()).toBeGreaterThan(3_500_000);

    expect((await call("/reset-password", { token, newPassword: "new-password-1" })).status).toBe(200);
    expect((await call("/reset-password", { token, newPassword: "other-password-1" })).status).toBe(400); // single use
    expect(await (await db()).select().from(session).where(eq(session.userId, u.id))).toEqual([]);
    expect((await call("/sign-in/email", { email: e, password: "old-password-1" })).status).toBe(401);
    expect((await call("/sign-in/email", { email: e, password: "new-password-1" })).status).toBe(200);
  });

  it("limits reset requests per address and per visitor, counting unknown addresses too", async () => {
    const e = mail("spam");
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await call("/request-password-reset", { email: e }, `10.1.0.${i}`)).status);
    expect(codes).toEqual([200, 200, 200, 429, 429]);
    const ipCodes: number[] = [];
    for (let i = 0; i < 12; i++) ipCodes.push((await call("/request-password-reset", { email: mail(`v${i}`) }, "93.184.216.34")).status);
    expect(ipCodes.filter((c) => c === 429).length).toBeGreaterThan(0);
    expect(ipCodes.slice(0, 10).every((c) => c === 200)).toBe(true);
  });
});
