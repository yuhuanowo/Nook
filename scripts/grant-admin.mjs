#!/usr/bin/env node
// Give the admin role to an existing account, from a shell on the server (or in the container):
//   node scripts/grant-admin.mjs you@example.com            grant
//   node scripts/grant-admin.mjs --revoke you@example.com   take it back
// Needs DATABASE_URL. For self-hosts without Google/GitHub/OIDC sign-in, where no provider can verify an address in
// NOOK_ADMIN_EMAILS: create the account in the app first, then run this once.
import { randomUUID } from "node:crypto";
import postgres from "postgres";

const args = process.argv.slice(2);
const revoke = args.includes("--revoke");
const email = args
  .find((a) => !a.startsWith("--"))
  ?.trim()
  .toLowerCase();
if (!email || !process.env.DATABASE_URL) {
  console.error("usage: DATABASE_URL=... node scripts/grant-admin.mjs [--revoke] <email>");
  process.exit(2);
}

const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
try {
  const [u] = await sql`select id, email, role from "user" where lower(email) = ${email}`;
  if (!u) {
    console.error(`No account with the address ${email}. Sign up in the app first (or sign in with a provider), then run this again.`);
    process.exit(1);
  }
  const role = revoke ? "user" : "admin";
  if (u.role !== role) {
    await sql`update "user" set role = ${role} where id = ${u.id}`;
    await sql`insert into admin_audit (id, at, actor_id, actor_email, action, target_type, target_id, target_label, detail)
      values (${randomUUID()}, ${Date.now()}, 'system', 'system', ${revoke ? "admin.revoke" : "admin.grant"}, 'user', ${u.id}, ${u.email}, ${sql.json({ by: "scripts/grant-admin.mjs" })})`;
  }
  console.log(`${u.email}: role is now "${role}"${u.role === role ? " (it already was)" : ""}`);
} finally {
  await sql.end({ timeout: 2 });
}
