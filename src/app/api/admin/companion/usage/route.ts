import { connection } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { siteUsage } from "@/lib/agent/usage";

/** Usage across everyone for the last ?days= (1–90, default 30): by model, by day, top people. */
export async function GET(req: Request) {
  await connection();
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const days = Math.max(1, Math.min(90, Number(new URL(req.url).searchParams.get("days")) || 30));
  return Response.json(await siteUsage(days));
}
