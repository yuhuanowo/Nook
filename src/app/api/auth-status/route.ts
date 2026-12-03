/** Whether sign-in is available on this deployment (it needs a database). */
export function GET() {
  return Response.json({ enabled: !!process.env.DATABASE_URL });
}
