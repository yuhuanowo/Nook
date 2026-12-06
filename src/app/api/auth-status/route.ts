import { socialProviders } from "@/lib/auth/server";

/** What sign-in this deployment offers (it needs a database; providers need their OAuth apps). */
export function GET() {
  const enabled = !!process.env.DATABASE_URL;
  return Response.json({
    enabled,
    providers: enabled ? Object.keys(socialProviders()) : [],
    devEmail: enabled && process.env.NOOK_DEV_EMAIL_LOGIN === "1" && process.env.NODE_ENV !== "production",
  });
}
