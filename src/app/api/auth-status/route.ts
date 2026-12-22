import { connection } from "next/server";
import { emailLoginEnabled, listProviders, missingProviders } from "@/lib/auth/providers";
import { mailEnabled } from "@/lib/mail";
import { getSiteSettings } from "@/lib/admin/site-settings";

/** What sign-in this deployment offers (it needs a database; providers need their OAuth apps). */
export async function GET() {
  // read the environment per request: without this Next prerenders the answer at BUILD time,
  // when there's no DATABASE_URL, and the live site says sign-in is closed forever
  await connection();
  const enabled = !!process.env.DATABASE_URL;
  const site = enabled ? await getSiteSettings() : null;
  return Response.json({
    enabled,
    providers: enabled ? listProviders() : [],
    email: enabled && emailLoginEnabled() && !!site?.emailLogin,
    // "forgot password" needs mail (Resend or SMTP); without it the sign-in form doesn't offer it
    mail: enabled && mailEnabled(),
    // a new account by email: registration open and email sign-up on (off by default without mail)
    emailSignUp: enabled && emailLoginEnabled() && !!site?.emailLogin && !!site?.registrationOpen && !!site?.emailSignUp,
    // /admin → 網站設定 can close new sign-ups
    registration: enabled && !!site?.registrationOpen,
    // built-ins that aren't set up yet, so the page can say so instead of hiding them
    missing: enabled ? missingProviders() : [],
    // only while developing: where each provider must send people back to
    callbackBase: process.env.NODE_ENV !== "production" ? `${(process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, "")}/api/auth/callback` : null,
  });
}
