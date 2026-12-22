import { mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { credsEnv } from "./creds";
import { allowedEnv } from "./env-allow";
import { fastModel } from "./fast";
import { defaultModel } from "./models";

/*
 * Where and how the Agent SDK's CLI runs for the companion.
 *
 * It must not see this app's files or anyone's ~/.claude: it runs in an empty
 * working directory with its own config dir (sessions are mirrored to Postgres,
 * so this scratch space can be wiped by a deploy). Both sit under
 * NOOK_AGENT_DIR (default: <tmp>/nook-agent), which must be writable by the
 * server's user. The path is the same on every deploy, so the SDK's session
 * keys (derived from the working directory) stay stable.
 */

export function agentDirs() {
  const root = process.env.NOOK_AGENT_DIR || path.join(os.tmpdir(), "nook-agent");
  const cwd = path.join(root, "cwd");
  const config = path.join(root, "config");
  mkdirSync(cwd, { recursive: true });
  mkdirSync(config, { recursive: true });
  return { root, cwd, config };
}

/** The Nook study-skills plugin (skills/ = /計畫 /拆任務 /考我 /解釋 /回顧). */
export const pluginDir = () => process.env.NOOK_AGENT_PLUGIN_DIR || path.join(process.cwd(), "agent-plugin");

/** The CLI's environment: an allowlist of the server's (see env-allow.ts: gateway and keys, no database or auth secrets) plus what keeps it contained and on the right models. */
export function agentEnv(): Record<string, string | undefined> {
  const { config } = agentDirs();
  const fast = fastModel();
  return {
    ...allowedEnv(),
    CLAUDE_CONFIG_DIR: config,
    // only Nook's own subagents (規劃師, 家教, 記憶整理), not the coding agents
    CLAUDE_AGENT_SDK_DISABLE_BUILTIN_AGENTS: "1",
    CLAUDE_CODE_DISABLE_EXPLORE_PLAN_AGENTS: "1",
    // the CLI's "haiku" jobs (WebFetch summaries, titles) and model aliases go to the configured models
    ANTHROPIC_SMALL_FAST_MODEL: fast,
    ANTHROPIC_DEFAULT_HAIKU_MODEL: fast,
    ANTHROPIC_DEFAULT_SONNET_MODEL: process.env.ANTHROPIC_DEFAULT_SONNET_MODEL || defaultModel(),
    ANTHROPIC_DEFAULT_OPUS_MODEL: process.env.ANTHROPIC_DEFAULT_OPUS_MODEL || defaultModel(),
    CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION: "true",
    CLAUDE_CODE_MAX_RETRIES: process.env.CLAUDE_CODE_MAX_RETRIES || "3",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    DISABLE_TELEMETRY: "1",
    DISABLE_AUTOUPDATER: "1",
    CLAUDE_AGENT_SDK_CLIENT_APP: "nook-companion/2",
    // a student's own key and gateway (BYOK) replace Nook's for this session
    ...credsEnv(),
  };
}
