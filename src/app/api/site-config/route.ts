import { connection } from "next/server";

/**
 * Public settings the browser needs that are set on the server at run time (Dokploy env), not baked
 * in at build. Spotify's Client ID is public (PKCE, no secret).
 */
export async function GET() {
  await connection();
  return Response.json({ spotifyClientId: runtimeEnv("SPOTIFY_CLIENT_ID") ?? runtimeEnv("NEXT_PUBLIC_SPOTIFY_CLIENT_ID") }, { headers: { "cache-control": "no-store" } });
}

/**
 * A variable as the server was started with it. Next replaces process.env.NEXT_PUBLIC_* with its
 * BUILD-time value (even a computed key gets folded), so look it up by walking the real env.
 */
function runtimeEnv(name: string): string | null {
  for (const [k, v] of Object.entries(process.env)) if (k === name && v) return v.trim();
  return null;
}
