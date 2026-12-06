export const dynamic = "force-dynamic";

/** Server time for 網路校時 (the client measures the round trip itself). */
export function GET() {
  return Response.json({ now: Date.now() }, { headers: { "cache-control": "no-store" } });
}
