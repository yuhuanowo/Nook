import { connection } from "next/server";

/**
 * Public settings the browser needs that are set on the server at run time (Dokploy env), not baked
 * in at build. Spotify's Client ID is public (PKCE, no secret).
 */
export async function GET() {
  await connection();
  // a computed key: Next inlines process.env.NEXT_PUBLIC_* at BUILD time even on the server, and
  // this has to be what the server was started with (Dokploy env)
  const env = process.env;
  const id = env["SPOTIFY_CLIENT_ID"] || env["NEXT_PUBLIC_" + "SPOTIFY_CLIENT_ID"] || null;
  return Response.json({ spotifyClientId: id }, { headers: { "cache-control": "no-store" } });
}
