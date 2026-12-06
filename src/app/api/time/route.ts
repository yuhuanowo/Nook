import { connection } from "next/server";

/** Server time for 網路校時 (the client measures the round trip itself). Never cached. */
export async function GET() {
  await connection();
  return Response.json({ now: Date.now() }, { headers: { "cache-control": "no-store" } });
}
