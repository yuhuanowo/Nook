/**
 * Against the real database (DATABASE_URL, e.g. from .env.local):
 *   set -a; . ./.env.local; set +a; pnpm vitest run security.int
 * Skipped otherwise. The admin bootstrap, the refusal to sign up a listed admin address, and what happens to a
 * squatted password account when its real owner arrives through a provider.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("admin bootstrap, sign-up refusal, pre-hijack (real database)", () => {
  process.env.BETTER_AUTH_SECRET ||= "test-secret-test-secret-test-secret";
  const tag = randomUUID().slice(0, 8);
  const listed = `boot-${tag}@example.com`;
  const created: string[] = [];

  const db = async () => (await import("@/lib/db/server")).getServerDb();
  const s = () => import("@/lib/db/schema");
  async function makeUser(email: string, o: { verified?: boolean; role?: string; password?: boolean } = {}) {
    const { user, account, session } = await s();
    const id = `t-${randomUUID()}`;
    const now = new Date();
    await (await db()).insert(user).values({ id, name: "t", email, emailVerified: !!o.verified, role: o.role ?? null, createdAt: now, updatedAt: now });
    if (o.password) await (await db()).insert(account).values({ id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: "x", createdAt: now, updatedAt: now });
    await (await db()).insert(session).values({ id: randomUUID(), token: randomUUID(), userId: id, expiresAt: new Date(Date.now() + 3600_000), createdAt: now, updatedAt: now });
    created.push(id);
    return id;
  }
  const roleOf = async (id: string) =>
    (
      await (
        await db()
      )
        .select({ r: (await s()).user.role })
        .from((await s()).user)
        .where(eq((await s()).user.id, id))
    )[0]?.r ?? null;

  beforeAll(async () => {
    const { siteSettings } = await s();
    await (await db()).delete(siteSettings).where(eq(siteSettings.key, "adminBootstrap"));
  });
  afterAll(async () => {
    const { user, siteSettings, adminAudit } = await s();
    const d = await db();
    await d.delete(adminAudit).where(inArray(adminAudit.targetId, created));
    await d.delete(user).where(inArray(user.id, created));
    await d.delete(user).where(eq(user.email, `signup-${tag}@example.com`));
    await d.delete(siteSettings).where(eq(siteSettings.key, "adminBootstrap"));
  });

  it("the bootstrap gives the role, once, to listed accounts that already exist, and audits it", async () => {
    process.env.NOOK_ADMIN_EMAILS = `${listed}, other-${tag}@example.com`;
    const owner = await makeUser(listed, { password: true });
    const stranger = await makeUser(`stranger-${tag}@example.com`, { password: true });
    const { bootstrapAdmins } = await import("./admin-bootstrap");
    expect(await bootstrapAdmins()).toEqual([listed]);
    expect(await roleOf(owner)).toBe("admin");
    expect(await roleOf(stranger)).toBeNull();

    // it never runs again: an account that shows up later with a listed address gets nothing
    const late = await makeUser(`other-${tag}@example.com`, { password: true });
    expect(await bootstrapAdmins()).toEqual([]);
    expect(await roleOf(late)).toBeNull();

    const { adminAudit } = await s();
    const rows = await (await db()).select().from(adminAudit).where(eq(adminAudit.targetId, owner));
    expect(rows.map((r) => r.action)).toEqual(["admin.bootstrap"]);

    const { isAdmin } = await import("./admin");
    expect(isAdmin({ email: listed, role: "admin", emailVerified: false })).toBe(true);
    expect(isAdmin({ email: `other-${tag}@example.com`, role: null, emailVerified: false })).toBe(false);
  });

  it("refuses to sign up a listed address with a password, in the request's language", async () => {
    process.env.NOOK_ADMIN_EMAILS = listed;
    process.env.BETTER_AUTH_URL ||= "http://localhost:3000";
    // email sign-up open (it is off by default without mail, which would refuse everything before this check)
    const was = process.env.NOOK_EMAIL_SIGNUP;
    process.env.NOOK_EMAIL_SIGNUP = "1";
    const fresh = () => delete (globalThis as { __nookSiteSettings?: unknown }).__nookSiteSettings;
    fresh();
    const { getAuth } = await import("./server");
    const post = (email: string, lang: string) =>
      getAuth().handler(
        new Request(`${process.env.BETTER_AUTH_URL}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: process.env.BETTER_AUTH_URL!, "accept-language": lang },
          body: JSON.stringify({ email, password: "password123", name: "x" }),
        }),
      );
    const en = await post(listed.toUpperCase(), "en");
    expect(en.status).toBe(403);
    const body = (await en.json()) as { code: string; message: string };
    expect(body.code).toBe("ADMIN_EMAIL_RESERVED");
    expect(body.message).toMatch(/reserved/i);
    expect(((await (await post(listed, "zh-TW")).json()) as { message: string }).message).toMatch(/保留/);
    const { user } = await s();
    expect(
      await (
        await db()
      )
        .select()
        .from(user)
        .where(eq(user.email, listed.toLowerCase()))
        .then((r) => r.filter((u) => !created.includes(u.id))),
    ).toEqual([]);
    // anyone else can still sign up (this deployment opens email sign-up without mail: NOOK_EMAIL_SIGNUP=1)
    try {
      expect((await post(`signup-${tag}@example.com`, "en")).status).toBe(200);
      // without mail, email sign-up is off unless the deployment says so: nobody could confirm the address
      delete process.env.NOOK_EMAIL_SIGNUP;
      fresh();
      const off = await post(`signup2-${tag}@example.com`, "zh-TW");
      expect(off.status).toBe(403);
      const b = (await off.json()) as { code: string; message: string };
      expect(b.code).toBe("EMAIL_SIGN_UP_CLOSED");
      expect(b.message).toMatch(/Email 註冊/);
      // and an explicit 0 closes it even with mail
      process.env.RESEND_API_KEY = "re_test";
      process.env.NOOK_EMAIL_SIGNUP = "0";
      fresh();
      expect(((await (await post(`signup3-${tag}@example.com`, "en")).json()) as { code: string }).code).toBe("EMAIL_SIGN_UP_CLOSED");
    } finally {
      delete process.env.RESEND_API_KEY;
      if (was === undefined) delete process.env.NOOK_EMAIL_SIGNUP;
      else process.env.NOOK_EMAIL_SIGNUP = was;
      fresh();
    }
    const { user: u } = await s();
    const made = await (
      await db()
    )
      .select({ id: u.id, email: u.email })
      .from(u)
      .where(inArray(u.email, [`signup-${tag}@example.com`, `signup2-${tag}@example.com`, `signup3-${tag}@example.com`]));
    expect(made.map((m) => m.email)).toEqual([`signup-${tag}@example.com`]);
    created.push(...made.map((m) => m.id));
  });

  it("without mail there is no reset-by-mail and no verification mail (an administrator hands over a link instead)", async () => {
    const { getAuth } = await import("./server");
    const o = (await getAuth().$context).options;
    expect(o.emailAndPassword?.sendResetPassword).toBeUndefined();
    expect(o.emailVerification).toBeUndefined();
    const r = await getAuth().handler(
      new Request(`${process.env.BETTER_AUTH_URL}/api/auth/request-password-reset`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: process.env.BETTER_AUTH_URL! },
        body: JSON.stringify({ email: listed }),
      }),
    );
    expect(r.status).toBe(400);
    expect(((await r.json()) as { code: string }).code).toBe("RESET_PASSWORD_DISABLED");
  });

  it("is configured so a provider identity must be verified and an unverified local account is not trusted", async () => {
    const { getAuth } = await import("./server");
    const o = (await getAuth().$context).options.account!;
    expect(o.accountLinking).toMatchObject({ enabled: true, trustedProviders: [], requireLocalEmailVerified: false });
    expect(o.encryptOAuthTokens).toBe(true);
  });

  it("a verified provider claiming an unverified password account removes the password and its sessions", async () => {
    const { unclaimUnverified } = await import("./unclaim");
    const { account, session } = await s();
    const victim = await makeUser(`victim-${tag}@example.com`, { password: true });
    expect(await unclaimUnverified({ userId: victim, providerId: "google" }, null)).toBe(true);
    expect(await (await db()).select().from(account).where(eq(account.userId, victim))).toEqual([]);
    expect(await (await db()).select().from(session).where(eq(session.userId, victim))).toEqual([]);
  });

  it("leaves a signed-in owner linking their own provider, a verified account, and credential accounts alone", async () => {
    const { unclaimUnverified } = await import("./unclaim");
    const { account, session } = await s();
    const me = await makeUser(`me-${tag}@example.com`, { password: true });
    expect(await unclaimUnverified({ userId: me, providerId: "github" }, me)).toBe(false);
    expect(await unclaimUnverified({ userId: me, providerId: "credential" }, null)).toBe(false);
    expect(await (await db()).select().from(account).where(eq(account.userId, me))).toHaveLength(1);
    const verified = await makeUser(`ver-${tag}@example.com`, { password: true, verified: true });
    expect(await unclaimUnverified({ userId: verified, providerId: "google" }, null)).toBe(false);
    expect(await (await db()).select().from(session).where(eq(session.userId, verified))).toHaveLength(1);
  });

  it("seals provider tokens saved in plain text, and leaves sealed ones alone", async () => {
    const { sealPlainTokens } = await import("./unclaim");
    const { account } = await s();
    const id = await makeUser(`tok-${tag}@example.com`);
    const plain = "ya29.a0AfH6SMBplaintexttoken-xyz";
    const sealed = "$ba$1$00aabbcc";
    await (
      await db()
    )
      .insert(account)
      .values({ id: randomUUID(), accountId: "g1", providerId: "google", userId: id, accessToken: plain, refreshToken: sealed, createdAt: new Date(), updatedAt: new Date() });
    await sealPlainTokens(async (t) => `$ba$1$${Buffer.from(t).toString("hex")}`, id); // only this test's account
    const [row] = await (await db()).select().from(account).where(eq(account.userId, id));
    expect(row.accessToken).toBe(`$ba$1$${Buffer.from(plain).toString("hex")}`);
    expect(row.refreshToken).toBe(sealed);
    expect(await sealPlainTokens(async () => "never", id)).toBe(0); // nothing plain is left
  });
});
