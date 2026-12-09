import { connection } from "next/server";
import { emailLoginEnabled, listProviders, missingProviders } from "@/lib/auth/providers";

/** What sign-in this deployment offers (it needs a database; providers need their OAuth apps). */
export async function GET() {
  // read the environment per request: without this Next prerenders the answer at BUILD time,
  // when there's no DATABASE_URL, and the live site says sign-in is closed forever
  await connection();
  const enabled = !!process.env.DATABASE_URL;
  return Response.json({
    enabled,
    providers: enabled ? listProviders() : [],
    email: enabled && emailLoginEnabled(),
    // built-ins that aren't set up yet, so the page can say so instead of hiding them
    missing: enabled ? missingProviders() : [],
    // only while developing: where each provider must send people back to
    callbackBase: process.env.NODE_ENV !== "production" ? `${(process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, "")}/api/auth/callback` : null,
  });
}
