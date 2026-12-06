import { listProviders, missingProviders } from "@/lib/auth/providers";

/** What sign-in this deployment offers (it needs a database; providers need their OAuth apps). */
export function GET() {
  const enabled = !!process.env.DATABASE_URL;
  return Response.json({
    enabled,
    providers: enabled ? listProviders() : [],
    devEmail: enabled && process.env.NOOK_DEV_EMAIL_LOGIN === "1" && process.env.NODE_ENV !== "production",
    // built-ins that aren't set up yet, so the page can say so instead of hiding them
    missing: enabled ? missingProviders() : [],
    // only while developing: where each provider must send people back to
    callbackBase: process.env.NODE_ENV !== "production" ? `${(process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, "")}/api/auth/callback` : null,
  });
}
