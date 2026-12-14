import { afterEach, describe, expect, it, vi } from "vitest";
import { explainFailure } from "./errors";
import { applyFilter, chooseFast, dedupe, defaultModel, isChatModel, prettyModel, providerOf, type Discovered } from "./models";

afterEach(() => vi.unstubAllEnvs());

const m = (id: string, label = prettyModel(id)): Discovered => ({ id, label, thinking: true, images: true, structured: false });
const gateway = [
  m("claude-opus-5.5", "Claude Opus 5.5"),
  m("gemini-3.5-flash", "Gemini 3.5 Flash"),
  m("gemini-3.5-flash-lite", "Gemini 3.5 Flash Lite"),
  m("gemini-embedding-2", "Gemini Embedding 2"),
  m("gpt-image-2", "GPT Image 2"),
  m("gpt-6-luna", "GPT-6 Luna"),
  m("qwen4-35b-a3b", "Qwen4 35B A3B"),
  m("anthropic/claude-opus-5-5", "Claude Opus 5.5"),
];

describe("model discovery", () => {
  it("offers chat models only", () => {
    expect(gateway.filter(isChatModel).map((x) => x.id)).not.toContain("gemini-embedding-2");
    expect(gateway.filter(isChatModel).map((x) => x.id)).not.toContain("gpt-image-2");
    expect(isChatModel(m("qwen4-35b-a3b"))).toBe(true);
  });
  it("keeps one entry per model, preferring the plain id", () => {
    const ids = dedupe(gateway).map((x) => x.id);
    expect(ids).toContain("claude-opus-5.5");
    expect(ids).not.toContain("anthropic/claude-opus-5-5");
  });
  it("NOOK_AGENT_MODELS filters: allow globs, '-' denies, the default always stays", () => {
    expect(applyFilter(gateway, "", "qwen4-35b-a3b")).toHaveLength(gateway.length);
    expect(applyFilter(gateway, "gemini-*", "qwen4-35b-a3b").map((x) => x.id)).toEqual(["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-embedding-2", "qwen4-35b-a3b"]);
    expect(applyFilter(gateway, "-claude-*,-anthropic/*", "qwen4-35b-a3b").map((x) => x.id)).not.toContain("claude-opus-5.5");
  });
  it("picks a fast model from the list", () => {
    expect(chooseFast(gateway)).toBe("gemini-3.5-flash-lite");
    expect(chooseFast([m("claude-haiku-5.5"), m("claude-opus-5.5")])).toBe("claude-haiku-5.5");
    expect(chooseFast([m("qwen4-35b-a3b")])).toBeNull();
  });
  it("groups by provider", () => {
    expect(providerOf("claude-opus-5.5")).toBe("anthropic");
    expect(providerOf("gemini-3.5-flash")).toBe("google");
    expect(providerOf("gpt-6-luna")).toBe("openai");
    expect(providerOf("qwen4-35b-a3b")).toBe("qwen");
    expect(providerOf("opencode/opencode/iceman-free")).toBe("other");
    expect(providerOf("opencode/nemotron-3.5-super-free")).toBe("nvidia");
  });
  it("names models the gateway does not describe, and has a default", () => {
    expect(prettyModel("claude-sonnet-5-5")).toBe("Claude Sonnet 5.5");
    vi.stubEnv("NOOK_AGENT_MODEL", "");
    expect(defaultModel()).toBe("claude-sonnet-5-5");
  });
});

describe("explainFailure", () => {
  it("tells quota, missing model, outage and anything else apart", () => {
    expect(explainFailure(new Error("API Error: 400 You have reached your specified API usage limits."), "en").code).toBe("quota");
    expect(explainFailure(new Error("not_found_error: model foo"), "en").code).toBe("model");
    expect(explainFailure("502", "en")).toMatchObject({ code: "unavailable" });
    expect(explainFailure(new Error("something odd"), "en").code).toBe("failed");
  });
});
