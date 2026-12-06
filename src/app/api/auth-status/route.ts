import { listProviders } from "@/lib/auth/providers";

/** What sign-in this deployment offers (it needs a database; providers need their OAuth apps). */
export function GET() {
  const enabled = !!process.env.DATABASE_URL;
  return Response.json({
    enabled,
    providers: enabled ? listProviders() : [],
    devEmail: enabled && process.env.NOOK_DEV_EMAIL_LOGIN === "1" && process.env.NODE_ENV !== "production",
  });
}
