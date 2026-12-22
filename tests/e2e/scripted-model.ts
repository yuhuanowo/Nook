import { createServer, type Server } from "node:http";

/*
 * A scripted stand-in for the model behind the companion: it speaks the Messages API
 * (streaming SSE) so the real Agent SDK loop, Nook's tools, the bridge and the page all
 * run for real; only the model's words come from a script. The dev server talks to it
 * when NOOK_AGENT_TEST_BASE_URL points here and the turn asks for model "nook-scripted".
 */

type Block = { type: "text"; text: string } | { type: "tool_use"; name: string; input: unknown };
/** Decide the reply from the request (its messages, including tool results). */
type Script = (req: { messages: { role: string; content: unknown }[]; system?: unknown; tools?: { name: string }[] }) => Block[];

let seq = 0;
function sse(blocks: Block[], model: string) {
  const out: string[] = [];
  const ev = (type: string, data: unknown) => out.push(`event: ${type}\ndata: ${JSON.stringify({ type, ...(data as object) })}\n\n`);
  ev("message_start", {
    message: { id: `msg_${++seq}`, type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } },
  });
  blocks.forEach((b, index) => {
    if (b.type === "text") {
      ev("content_block_start", { index, content_block: { type: "text", text: "" } });
      ev("content_block_delta", { index, delta: { type: "text_delta", text: b.text } });
    } else {
      ev("content_block_start", { index, content_block: { type: "tool_use", id: `toolu_${++seq}`, name: b.name, input: {} } });
      ev("content_block_delta", { index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } });
    }
    ev("content_block_stop", { index });
  });
  ev("message_delta", { delta: { stop_reason: blocks.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 12 } });
  ev("message_stop", {});
  return out.join("");
}

/** The text of the last user turn that isn't a tool result. */
export function lastUserText(messages: { role: string; content: unknown }[]) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== "user") continue;
    if (typeof m.content === "string") return m.content;
    if ((m.content as { type: string }[]).some((p) => p.type === "tool_result")) continue;
    const parts = (m.content as { type: string; text?: string }[]).filter((p) => p.type === "text").map((p) => p.text ?? "");
    if (parts.length) return parts.join("\n");
  }
  return "";
}

/** The newest tool result in the conversation (what the page answered), if the last turn ended with one. */
export function lastToolResult(messages: { role: string; content: unknown }[]) {
  // the CLI may append its own system-role reminders after the tool result
  const m = messages.filter((x) => x.role === "user" || x.role === "assistant").at(-1);
  if (m?.role !== "user" || typeof m.content === "string") return null;
  const r = (m.content as { type: string; content?: unknown }[]).find((p) => p.type === "tool_result");
  if (!r) return null;
  const c = r.content;
  return typeof c === "string" ? c : Array.isArray(c) ? c.map((x: { text?: string }) => x.text ?? "").join("") : JSON.stringify(c);
}

/** Optional: a model list for GET /v1/models, and a key every request must carry (a stand-in for someone's own gateway). */
interface GatewayOpts {
  models?: { id: string; display_name?: string; max_input_tokens?: number; max_tokens?: number; thinking?: boolean }[];
  key?: string;
  /** every request seen (method, path, the key it carried) */
  seen?: { method: string; path: string; key: string; model?: string; maxTokens?: number; thinking?: string; effort?: string }[];
  /** wait before answering a /v1/messages request (ms), to watch work in progress */
  delayMs?: (req: { messages: { role: string; content: unknown }[]; system?: unknown }) => number;
  /** answer with this HTTP error instead (e.g. 529, to see the SDK retry); undefined = answer normally */
  failWith?: (req: { messages: { role: string; content: unknown }[]; system?: unknown }) => number | undefined;
}

export function startScriptedModel(port: number, script: Script, opts: GatewayOpts = {}): Promise<Server> {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const key = String(req.headers["x-api-key"] ?? "") || String(req.headers.authorization ?? "").replace(/^Bearer /, "");
      const asked = body.startsWith("{") ? (JSON.parse(body) as { model?: string; max_tokens?: number; thinking?: { type: string }; output_config?: { effort?: string } }) : {};
      opts.seen?.push({ method: req.method ?? "", path: req.url ?? "", key, model: asked.model, maxTokens: asked.max_tokens, thinking: asked.thinking?.type, effort: asked.output_config?.effort });
      if (opts.key && key !== opts.key) {
        res.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }));
        return;
      }
      if (req.method === "GET" && req.url?.startsWith("/v1/models")) {
        const data = (opts.models ?? [{ id: "nook-scripted" }]).map((m) => ({
          type: "model",
          id: m.id,
          display_name: m.display_name ?? m.id,
          max_input_tokens: m.max_input_tokens,
          max_tokens: m.max_tokens,
          capabilities: { thinking: { supported: m.thinking ?? false }, image_input: { supported: false }, structured_outputs: { supported: false } },
        }));
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data, has_more: false }));
        return;
      }
      if (req.method === "POST" && req.url?.startsWith("/v1/messages/count_tokens")) {
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ input_tokens: 100 }));
        return;
      }
      if (req.method === "POST" && req.url?.startsWith("/v1/messages")) {
        const j = JSON.parse(body || "{}");
        // like a gateway whose provider has no web search (the one Nook runs on): the server tool is refused
        if ((j.tools ?? []).some((t: { type?: string }) => t.type?.startsWith("web_search"))) {
          res
            .writeHead(400, { "content-type": "application/json" })
            .end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "Provider 'scripted' does not support feature: web_search" } }));
          return;
        }
        const fail = opts.failWith?.({ messages: j.messages ?? [], system: j.system });
        const wait = opts.delayMs?.({ messages: j.messages ?? [], system: j.system }) ?? 0;
        if (fail) {
          // a failure can take its time too (a gateway timing out), so the retry can be seen
          setTimeout(() => res.writeHead(fail, { "content-type": "application/json" }).end(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } })), wait);
          return;
        }
        if (wait > 0) {
          setTimeout(() => answer(j), wait);
          return;
        }
        answer(j);
        return;
      }
      res.writeHead(404).end();

      function answer(j: { messages?: { role: string; content: unknown }[]; system?: unknown; tools?: { name: string }[]; stream?: boolean; model?: string }) {
        const blocks = script({ messages: j.messages ?? [], system: j.system, tools: j.tools });
        if (j.stream) {
          res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
          res.end(sse(blocks, j.model ?? "nook-scripted"));
        } else {
          const content = blocks.map((b) => (b.type === "text" ? b : { type: "tool_use", id: `toolu_${++seq}`, name: b.name, input: b.input }));
          res
            .writeHead(200, { "content-type": "application/json" })
            .end(JSON.stringify({ id: `msg_${++seq}`, type: "message", role: "assistant", model: j.model, content, stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 10 } }));
        }
      }
    });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
