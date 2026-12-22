import { z } from "zod";
import { decide } from "@/lib/agent/bridge";
import { jsonOr } from "@/lib/http/body";

const Body = z.object({
  runId: z.string().max(64),
  token: z.string().max(64),
  id: z.string().max(128),
  decision: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("answer"), answers: z.record(z.string().max(300), z.string().max(500)) }),
    z.object({ kind: z.literal("approve"), scope: z.enum(["once", "always"]) }),
    z.object({ kind: z.literal("deny"), reason: z.string().max(300).optional() }),
  ]),
});

/** The student answers the companion's question, or OKs / refuses an action it is waiting on. */
export async function POST(req: Request) {
  const body = Body.safeParse(await jsonOr(req, null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const ok = decide(body.data.runId, body.data.token, body.data.id, body.data.decision);
  return Response.json({ ok }, { status: ok ? 200 : 410 });
}
