import { and, eq, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { account, session, user } from "@/lib/db/schema";

/*
 * Pre-hijack: anyone can register victim@x with a password (nothing proves they own the address). If the
 * victim later signs in with Google, the provider's verified identity is linked into that account. The account
 * is the victim's now, so what the squatter set up on it must go: the password and every session it has.
 * A signed-in owner linking a provider to their own account keeps their password.
 */

/** Called before an account row is created. Returns true when it removed the password and sessions of an unverified account. */
export async function unclaimUnverified(row: { userId: string; providerId: string }, signedInAs: string | null): Promise<boolean> {
  if (row.providerId === "credential") return false;
  if (signedInAs === row.userId) return false;
  const db = getServerDb();
  const [u] = await db.select({ verified: user.emailVerified }).from(user).where(eq(user.id, row.userId));
  if (!u || u.verified) return false;
  const gone = await db
    .delete(account)
    .where(and(eq(account.userId, row.userId), eq(account.providerId, "credential")))
    .returning({ id: account.id });
  if (!gone.length) return false;
  await db.delete(session).where(eq(session.userId, row.userId));
  console.warn(`[auth] a verified ${row.providerId} identity claimed an unverified password account; its password and sessions were removed`);
  return true;
}

/** Better Auth's own test for "already sealed" (its envelope, or bare hex from an older config); anything else is plain text. */
const sealed = (t: string) => t.startsWith("$ba$") || (t.length % 2 === 0 && /^[0-9a-f]+$/i.test(t));

/** Provider tokens are sealed at rest (account.encryptOAuthTokens); rows from before that are sealed here, once, at start. */
export async function sealPlainTokens(seal: (plain: string) => Promise<string>, onlyUser?: string): Promise<number> {
  const db = getServerDb();
  const rows = await db
    .select({ id: account.id, a: account.accessToken, r: account.refreshToken })
    .from(account)
    .where(
      onlyUser
        ? and(eq(account.userId, onlyUser), sql`(${account.accessToken} is not null or ${account.refreshToken} is not null)`)
        : sql`${account.accessToken} is not null or ${account.refreshToken} is not null`,
    );
  let n = 0;
  for (const r of rows) {
    const set: { accessToken?: string; refreshToken?: string } = {};
    if (r.a && !sealed(r.a)) set.accessToken = await seal(r.a);
    if (r.r && !sealed(r.r)) set.refreshToken = await seal(r.r);
    if (!Object.keys(set).length) continue;
    await db.update(account).set(set).where(eq(account.id, r.id));
    n++;
  }
  return n;
}

/** Removes an account's password and every session it has (the account stays, with its provider sign-ins). Returns whether there was a password. */
export async function dropPassword(userId: string): Promise<boolean> {
  const db = getServerDb();
  const gone = await db
    .delete(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
    .returning({ id: account.id });
  await db.delete(session).where(eq(session.userId, userId));
  return gone.length > 0;
}
