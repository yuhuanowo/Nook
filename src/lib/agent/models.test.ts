import { afterEach, describe, expect, it, vi } from "vitest";
import { explainFailure } from "./errors";
import { allowedModels, defaultModel, pickModel, prettyModel, thinkingFor } from "./models";

afterEach(() => vi.unstubAllEnvs());

describe("companion models", () => {
  it("offers the default first, then the extra list, without repeats", () => {
    vi.stubEnv("NOOK_AGENT_MODEL", "qwen4-35b-a3b");
    vi.stubEnv("NOOK_AGENT_MODELS", " gemini-3.5-flash, qwen4-35b-a3b ,,gpt-6-luna");
    expect(defaultModel()).toBe("qwen4-35b-a3b");
    expect(allowedModels()).toEqual(["qwen4-35b-a3b", "gemini-3.5-flash", "gpt-6-luna"]);
  });

  it("only lets the browser pick an offered model", () => {
    vi.stubEnv("NOOK_AGENT_MODEL", "claude-opus-5-5");
    vi.stubEnv("NOOK_AGENT_MODELS", "claude-haiku-5-5");
    expect(pickModel("claude-haiku-5-5")).toBe("claude-haiku-5-5");
    expect(pickModel("some-expensive-model")).toBe("claude-opus-5-5");
    expect(pickModel(undefined)).toBe("claude-opus-5-5");
  });

  it("names models the gateway does not describe", () => {
    expect(prettyModel("claude-sonnet-5-5")).toBe("Claude Sonnet 5.5");
    expect(prettyModel("anthropic/claude-opus-4-6")).toBe("Claude Opus 4.6");
    expect(prettyModel("qwen4-35b-a3b")).toBe("Qwen4 35b A3b");
  });

  it("thinks adaptively on newer Claude models and with a budget elsewhere", () => {
    expect(thinkingFor("claude-opus-5-5", false, true)).toEqual({ thinking: { type: "adaptive", display: "summarized" }, effort: "low" });
    expect(thinkingFor("claude-sonnet-4-6", true, true)).toMatchObject({ effort: "high" });
    expect(thinkingFor("gemini-3.5-flash", true, true)).toEqual({ thinking: { type: "enabled", budgetTokens: 6000, display: "summarized" } });
    expect(thinkingFor("gemma-4-31b-it", false, false)).toEqual({ thinking: { type: "disabled" } });
  });
});

describe("explainFailure", () => {
  it("tells quota, missing model, outage and anything else apart", () => {
    expect(explainFailure(new Error("API Error: 400 You have reached your specified API usage limits.")).code).toBe("quota");
    expect(explainFailure(new Error("not_found_error: model foo")).code).toBe("model");
    expect(explainFailure("502")).toMatchObject({ code: "unavailable" });
    expect(explainFailure(new Error("something odd")).code).toBe("failed");
  });
});
