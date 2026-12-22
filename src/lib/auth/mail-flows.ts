import { APIError } from "better-auth/api";
import { apiMessage } from "@/i18n/errors";
import { requestLang, userLang } from "@/i18n/server";
import { clientBucket } from "@/lib/http/client-ip";
import { failureLimit, rateLimit } from "@/lib/rate-limit";
import { sendMail } from "@/lib/mail";
import { renderMail, type MailKind } from "@/lib/mail/templates";

/*
 * The two mails Better Auth asks us to send: the password reset link and the address verification link.
 * What is sent, to whom, and how often is decided here; the tokens (one hour, single use) are Better Auth's.
 */

const HOUR = 3_600_000;
const QUARTER = 15 * 60_000;
/**
 * Per address and per visitor (the address from lib/http/client-ip, which knows the proxies and the CDN in front),
 * for the routes anyone can call: those that cost a mail, and password sign-in (guessing). Better Auth's own limiter
 * is off: it takes the first X-Forwarded-For entry, which the client writes.
 */
const limits = {
  reset: { address: rateLimit(3, HOUR), ip: rateLimit(10, HOUR) },
  verify: { address: rateLimit(5, HOUR), ip: rateLimit(15, HOUR) },
  // a class signing up together shares its school's address
  signUp: { address: rateLimit(5, HOUR), ip: rateLimit(60, HOUR) },
  // every password attempt from one visitor; failed ones per address below (signing in again and again is fine)
  signIn: { ip: rateLimit(90, QUARTER) },
} as const;

/** wrong passwords per address: ten in fifteen minutes, then that address waits, whoever is asking */
const wrongPasswords = failureLimit(10, QUARTER);
export const signInLocked = (email: string) => !!email && wrongPasswords.blocked(email.trim().toLowerCase());
export const signInFailed = (email: string) => void (email && wrongPasswords.fail(email.trim().toLowerCase()));

type LimitedRoute = keyof typeof limits;

/** True when this request is within its limits. The address counts whether or not an account exists, so the answer reveals nothing. */
export function withinLimit(route: LimitedRoute, email: string, req: Request | undefined | null): boolean {
  const l = limits[route];
  const now = Date.now();
  // no address (a sign-up without mail, where the address costs nothing): the visitor's limit only
  const key = email.trim().toLowerCase();
  const byAddress = key && "address" in l ? l.address(`${route}:${key}`, now) : true;
  if (!req) return byAddress;
  const b = clientBucket(req);
  const byIp = l.ip(`${route}:${b.key}`, now, b.scale);
  return byAddress && byIp;
}

export async function refuseTooMany(req: Request | undefined | null): Promise<never> {
  const lang = req ? await requestLang(req) : "zh-TW";
  throw new APIError("TOO_MANY_REQUESTS", { message: apiMessage(lang, "tooMany"), code: "TOO_MANY_REQUESTS" });
}

async function deliver(kind: MailKind, user: { id: string; email: string; name?: string | null }, url: string, req: Request | undefined | null) {
  try {
    // the language of the page the person is on; with no request (a resend from a job) the room's language
    const lang = req ? await requestLang(req) : await userLang(user.id);
    await sendMail(renderMail(kind, lang, { to: user.email, name: user.name, url }));
  } catch (e) {
    // nobody is waiting on this (and the answer must not depend on it): say so in the log, without the address or link
    console.error(`[nook mail] ${kind} mail could not be sent:`, e instanceof Error ? e.message : e);
  }
}

/** The page that takes a reset token. Better Auth's own link goes through its API first; ours goes straight there. */
export const resetPageUrl = (origin: string, token: string) => `${origin.replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}`;

export const sendResetMail = async ({ user, url, token }: { user: { id: string; email: string; name?: string | null }; url: string; token: string }, req?: Request) =>
  deliver("reset", user, resetPageUrl(new URL(url).origin, token), req);

export const sendVerifyMail = async ({ user, url }: { user: { id: string; email: string; name?: string | null }; url: string }, req?: Request) => deliver("verify", user, url, req);
