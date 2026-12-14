import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import type { Page } from "@playwright/test";

/*
 * The dev server lists some addresses in NOOK_ADMIN_EMAILS, but a listed address can't be signed up by password any
 * more (nobody has verified it). The tests make the account the way the product allows: sign up under a throwaway
 * address, then give that account the admin address and role straight in the database, as an operator would with
 * scripts/grant-admin.mjs.
 */

function databaseUrl(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const m = /^DATABASE_URL=(.*)$/m.exec(readFileSync(join(process.cwd(), ".env.local"), "utf8"));
    return m ? m[1].trim().replace(/^["']|["']$/g, "") : null;
  } catch {
    return null;
  }
}

/** True when the account is ready to sign in with `password`; false without a database. */
export async function ensureAdmin(page: Page, email: string, name: string, password = "password123"): Promise<boolean> {
  const url = databaseUrl();
  if (!url) return false;
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const [have] = await sql`select id from "user" where lower(email) = ${email.toLowerCase()}`;
    if (!have) {
      const tmp = `grant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
      const status = await page.evaluate(
        async ({ email, name, password }) =>
          (await fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, name }) })).status,
        { email: tmp, name, password },
      );
      if (status !== 200) return false;
      await sql`update "user" set email = ${email.toLowerCase()}, email_verified = true, role = 'admin' where email = ${tmp}`;
      // that sign-up signed this browser in as the throwaway account: start clean
      await page.context().clearCookies();
    } else {
      await sql`update "user" set email_verified = true, role = 'admin' where id = ${have.id}`;
    }
    return true;
  } finally {
    await sql.end({ timeout: 2 });
  }
}
