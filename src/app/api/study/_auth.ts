import { connection } from "next/server";
import { getUser } from "@/lib/auth/session";

/** The signed-in student for a study route, or the response to send instead. */
export async function studyUser(): Promise<{ id: string } | Response> {
  await connection();
  if (!process.env.DATABASE_URL) return Response.json({ error: "no-database" }, { status: 503 });
  const user = await getUser().catch(() => null);
  return user ?? Response.json({ error: "unauthorized" }, { status: 401 });
}
