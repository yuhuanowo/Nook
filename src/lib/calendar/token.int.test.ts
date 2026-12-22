/**
 * Against the real database (DATABASE_URL, e.g. from .env.local):
 *   pnpm vitest run token
 * Skipped otherwise. A Google account row with a fresh token: googleToken() must hand it back
 * (it once asked Better Auth for the wrong id and got "Account not found").
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("Google access token (real database)", () => {
  // the provider has to be configured for Better Auth to hand out its tokens
  process.env.GOOGLE_CLIENT_ID ||= "test.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET ||= "test";
  process.env.BETTER_AUTH_SECRET ||= "test-secret-test-secret-test-secret";
  const userId = `t-${randomUUID()}`;

  afterAll(async () => {
    const { getServerDb } = await import("@/lib/db/server");
    const s = await import("@/lib/db/schema");
    await getServerDb().delete(s.user).where(eq(s.user.id, userId));
  });

  it("returns the stored token for the user's Google account", async () => {
    const { getServerDb } = await import("@/lib/db/server");
    const s = await import("@/lib/db/schema");
    const db = getServerDb();
    const now = new Date();
    await db.insert(s.user).values({ id: userId, name: "token test", email: `${userId}@example.com`, emailVerified: true, createdAt: now, updatedAt: now });
    await db.insert(s.account).values({
      id: randomUUID(),
      accountId: "google-sub-123", // Google's id for the person: NOT what Better Auth looks up by
      providerId: "google",
      userId,
      accessToken: "fresh-token",
      refreshToken: "refresh",
      accessTokenExpiresAt: new Date(Date.now() + 3_600_000),
      scope: "openid email profile https://www.googleapis.com/auth/calendar",
      createdAt: now,
      updatedAt: now,
    });
    const { googleToken } = await import("./run");
    expect(await googleToken(userId)).toBe("fresh-token");
  });
});
