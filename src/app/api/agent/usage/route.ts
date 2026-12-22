import { connection } from "next/server";
import { myUsage } from "@/lib/agent/usage";
import { getUser } from "@/lib/auth/session";
import { loadSite } from "@/lib/agent/site";

/** 用量: your calls today and this month, by model and by who paid (Nook's key / yours), and what is left of the free quota. */
export async function GET() {
  await connection();
  const user = process.env.DATABASE_URL ? await getUser().catch(() => null) : null;
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  await loadSite();
  return Response.json(await myUsage(user.id));
}
