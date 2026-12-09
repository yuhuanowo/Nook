import { connection } from "next/server";
import { getUser } from "@/lib/auth/session";
import { forget, readMemory } from "@/lib/agent/memory";

/** The student can see — and erase — everything the companion remembers about them. */
export async function GET() {
  await connection(); // per request, never the build-time answer
  if (!process.env.DATABASE_URL) return Response.json({ items: [] });
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json({ items: await readMemory(user.id) });
}

export async function DELETE(req: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const key = new URL(req.url).searchParams.get("key") ?? undefined;
  await forget(user.id, key);
  return Response.json({ items: await readMemory(user.id) });
}
