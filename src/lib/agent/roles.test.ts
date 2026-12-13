import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { candidates, chooseVision, modelRoles, resetRoles, visionCandidates } from "./roles";
import type { RawModel } from "./models";

const m = (id: string, images = false, structured = false): RawModel => ({ id, images, structured });
const GATEWAY: RawModel[] = [
  m("qwen4-35b-a3b", true, false),
  m("gemini-3.5-flash", true, true),
  m("gemini-3.5-flash-lite", true, true),
  m("google/gemini-3.5-flash", true, true),
  m("gemma-4-31b-it", false, true),
  m("gpt-6-luna", true, true),
  m("gemini-embedding-2"),
  m("gpt-image-2", true),
];

describe("role resolution", () => {
  it("orders vision candidates: the chat model, then quick structured-output models", () => {
    expect(visionCandidates(GATEWAY, "qwen4-35b-a3b").slice(0, 3)).toEqual(["qwen4-35b-a3b", "gemini-3.5-flash", "gpt-6-luna"]);
    expect(chooseVision(GATEWAY, "gemma-4-31b-it")).toBe("gemini-3.5-flash");
    expect(chooseVision([m("qwen4-35b-a3b", true)], "qwen4-35b-a3b")).toBe("qwen4-35b-a3b");
    expect(chooseVision([m("gemma-4-31b-it", false, true)], "gemma-4-31b-it")).toBeNull();
  });
  it("finds endpoint models by name, plain ids first", () => {
    expect(candidates(GATEWAY, "embedding")).toEqual(["gemini-embedding-2"]);
    expect(candidates(GATEWAY, "image")).toEqual(["gpt-image-2"]);
    expect(candidates(GATEWAY, "transcription")).toEqual([]);
    expect(candidates([m("openai/whisper-1"), m("whisper-1")], "transcription")).toEqual(["whisper-1", "openai/whisper-1"]);
    expect(candidates([m("tts-1"), m("gpt-4o-mini-tts")], "speech")).toEqual(["tts-1", "gpt-4o-mini-tts"]);
  });
});

describe("probing", () => {
  const env = { ...process.env };
  let calls: string[];
  beforeEach(() => {
    resetRoles();
    (globalThis as { __nookVision?: Map<string, unknown> }).__nookVision?.clear();
    (globalThis as { __nookImageGen?: Map<string, unknown> }).__nookImageGen?.clear();
    (globalThis as { __nookModelsBy?: Map<string, unknown> }).__nookModelsBy?.clear();
    (globalThis as { __nookSite?: unknown }).__nookSite = undefined;
    process.env.ANTHROPIC_BASE_URL = "https://gw.test";
    process.env.ANTHROPIC_API_KEY = "k";
    process.env.NOOK_AGENT_MODEL = "qwen4-35b-a3b";
    delete process.env.NOOK_AGENT_VISION_MODEL;
    delete process.env.NOOK_AGENT_TTS_MODEL;
    calls = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const path = new URL(url).pathname;
      calls.push(path);
      if (path === "/v1/models")
        return Response.json({
          data: [...GATEWAY, m("whisper-1"), m("tts-1")].map((x) => ({ id: x.id, capabilities: { image_input: { supported: x.images }, structured_outputs: { supported: x.structured } } })),
        });
      if (path === "/v1/embeddings") return Response.json({ data: [{ index: 0, embedding: [0.1, 0.2] }] });
      if (path === "/v1/images/generations") return JSON.parse(String(init?.body ?? "{}")).prompt ? new Response("error code: 502", { status: 502 }) : new Response("{}", { status: 422 });
      if (path === "/v1/messages") {
        const model = JSON.parse(String(init?.body)).model;
        // they read the probe image, except gemini-3.5-flash (rate-limited right now)
        if (model === "gemini-3.5-flash") return new Response("rate limit", { status: 429 });
        return Response.json({ content: [{ type: "text", text: model === "gemma-4-31b-it" ? "I can't see images" : "NOOK 483" }] });
      }
      if (path.startsWith("/v1/audio")) return new Response("no provider", { status: 503 });
      return new Response("", { status: 404, statusText: String(init?.method) });
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...env };
    resetRoles();
  });

  it("reports what works and what is missing, with a hint", async () => {
    const roles = await modelRoles();
    const by = Object.fromEntries(roles.map((r) => [r.role, r]));
    expect(by.vision.model).toBe("qwen4-35b-a3b"); // the chat model is checked first and reads the probe
    expect(by.embedding.model).toBe("gemini-embedding-2");
    // 422 on an empty body says the route validates, but a real generation fails: not available
    expect(by.image).toMatchObject({ model: null, source: "missing" });
    expect(by.image.failed?.[0].reason).toMatch(/502/);
    expect(by.transcription).toMatchObject({ model: null, source: "missing" }); // 503: nothing behind it
    expect(by.transcription.hint).toBe("roles.hint.transcription");
    expect(by.speech.source).toBe("missing");
  });

  it("skips a vision model that fails the real check and uses the next", async () => {
    process.env.NOOK_AGENT_MODEL = "gemma-4-31b-it";
    const v = (await modelRoles()).find((r) => r.role === "vision")!;
    expect(v.failed?.[0]).toMatchObject({ model: "gemini-3.5-flash", reason: "roles.reason.rateLimited" });
    expect(v.model).toBe("gpt-6-luna");
    expect(v.fallback).toBe("roles.fallback.vision");
  });

  it("caches the probe", async () => {
    await modelRoles();
    const n = calls.length;
    await modelRoles();
    expect(calls.length).toBe(n);
  });

  it("lets env pin a role without probing it", async () => {
    process.env.NOOK_AGENT_TTS_MODEL = "my-tts";
    process.env.NOOK_AGENT_VISION_MODEL = "gpt-6-luna";
    const roles = await modelRoles();
    expect(roles.find((r) => r.role === "speech")).toMatchObject({ model: "my-tts", source: "env" });
    expect(roles.find((r) => r.role === "vision")).toMatchObject({ model: "gpt-6-luna", source: "env" });
    expect(calls).not.toContain("/v1/audio/speech");
  });

  it("degrades to missing when the gateway is unreachable", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("offline");
    });
    const roles = await modelRoles();
    expect(roles.find((r) => r.role === "chat")?.model).toBe("qwen4-35b-a3b");
    for (const r of ["vision", "embedding", "image", "transcription", "speech"]) expect(roles.find((x) => x.role === r)?.source).toBe("missing");
  });
});
