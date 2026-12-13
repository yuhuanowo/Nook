import { connection } from "next/server";
import { getSiteSettings } from "@/lib/admin/site-settings";

/**
 * Public settings the browser needs that are set on the server at run time (Dokploy env), not baked
 * in at build. Spotify's Client ID is public (PKCE, no secret).
 */
export async function GET() {
  await connection();
  // /admin → 網站設定: what every visitor sees (a notice, maintenance) and a new visitor starts with
  const site = await getSiteSettings();
  return Response.json(
    {
      spotifyClientId: runtimeEnv("SPOTIFY_CLIENT_ID") ?? runtimeEnv("NEXT_PUBLIC_SPOTIFY_CLIENT_ID"),
      announcement: site.announcement,
      maintenance: site.maintenance,
      defaultSceneId: site.defaultSceneId,
      defaultHomeWidgets: site.defaultHomeWidgets,
    },
    { headers: { "cache-control": "no-store" } },
  );
}

/**
 * A variable as the server was started with it. Next replaces process.env.NEXT_PUBLIC_* with its
 * BUILD-time value (even a computed key gets folded), so look it up by walking the real env.
 */
function runtimeEnv(name: string): string | null {
  for (const [k, v] of Object.entries(process.env)) if (k === name && v) return v.trim();
  return null;
}
