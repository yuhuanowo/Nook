import { z } from "zod";
import { deliver } from "@/lib/agent/bridge";
import { PageResultSchema, type PageResult } from "@/lib/agent/tool-specs";
import { jsonOr } from "@/lib/http/body";

const Body = z.object({ runId: z.string().max(64), token: z.string().max(64), id: z.string().max(128), result: PageResultSchema });

/** The page's answer to one tool call of a running turn (the run's token proves it is that page). */
export async function POST(req: Request) {
  const body = Body.safeParse(await jsonOr(req, null, 2 * 1024 * 1024));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const ok = deliver(body.data.runId, body.data.token, body.data.id, body.data.result as PageResult);
  return Response.json({ ok }, { status: ok ? 200 : 410 });
}
