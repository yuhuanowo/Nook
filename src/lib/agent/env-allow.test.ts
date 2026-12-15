import { describe, expect, it } from "vitest";
import { allowedEnv } from "./env-allow";

describe("the CLI's environment", () => {
  const src = {
    PATH: "/usr/bin",
    HOME: "/home/x",
    LC_ALL: "C",
    HTTPS_PROXY: "http://p",
    ANTHROPIC_API_KEY: "k",
    ANTHROPIC_BASE_URL: "https://gw",
    CLAUDE_CODE_MAX_RETRIES: "3",
    DATABASE_URL: "postgres://secret",
    BETTER_AUTH_SECRET: "s",
    GOOGLE_CLIENT_SECRET: "g",
    GITHUB_CLIENT_SECRET: "h",
    OIDC_CLIENT_SECRET: "o",
    NOOK_ADMIN_EMAILS: "a@b",
    AWS_SECRET_ACCESS_KEY: "aws",
  };
  it("keeps what the CLI needs and drops the server's secrets", () => {
    const e = allowedEnv(src);
    expect(e).toMatchObject({ PATH: "/usr/bin", HOME: "/home/x", LC_ALL: "C", HTTPS_PROXY: "http://p", ANTHROPIC_API_KEY: "k", ANTHROPIC_BASE_URL: "https://gw", CLAUDE_CODE_MAX_RETRIES: "3" });
    for (const k of ["DATABASE_URL", "BETTER_AUTH_SECRET", "GOOGLE_CLIENT_SECRET", "GITHUB_CLIENT_SECRET", "OIDC_CLIENT_SECRET", "NOOK_ADMIN_EMAILS", "AWS_SECRET_ACCESS_KEY"])
      expect(e).not.toHaveProperty(k);
  });
  it("passes extra names the operator lists", () => {
    expect(allowedEnv({ ...src, NOOK_AGENT_ENV_PASS: "AWS_SECRET_ACCESS_KEY, NOPE" })).toHaveProperty("AWS_SECRET_ACCESS_KEY", "aws");
  });
});
