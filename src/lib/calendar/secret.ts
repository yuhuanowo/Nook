import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * A CalDAV password (an iCloud app-specific password, say) is stored encrypted
 * with a key derived from BETTER_AUTH_SECRET: a database dump alone doesn't
 * reveal it. AES-256-GCM, "v1.<iv>.<tag>.<data>" in base64url.
 */
function key(purpose: string) {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set");
  return createHash("sha256").update(`${purpose}:${s}`).digest();
}

/** `purpose` separates keys by use ("nook-calendar" for CalDAV passwords, "nook-byok" for gateway keys). */
export function seal(plain: string, purpose = "nook-calendar"): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(purpose), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function open(sealed: string, purpose = "nook-calendar"): string {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1") throw new Error("unknown secret format");
  const d = createDecipheriv("aes-256-gcm", key(purpose), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}
