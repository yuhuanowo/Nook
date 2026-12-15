/*
 * What the Agent SDK's CLI gets from the server's environment. The process holds the database URL, the auth secret and
 * every OAuth secret; the CLI needs none of them, so it receives a short allowlist instead of a copy of everything.
 */

const EXACT = new Set([
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "LANG",
  "LANGUAGE",
  "TZ",
  "TMPDIR",
  "TEMP",
  "TMP",
  "TERM",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "NODE_TLS_REJECT_UNAUTHORIZED",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "ALL_PROXY",
  "http_proxy",
  "https_proxy",
  "no_proxy",
  "all_proxy",
  "SystemRoot",
  "ComSpec",
  "PATHEXT",
]);
/** the gateway and models (ANTHROPIC_*), and the CLI's own switches */
const PREFIX = ["LC_", "ANTHROPIC_", "CLAUDE_CODE_", "CLAUDE_AGENT_SDK_", "CLAUDE_CONFIG_"];

export function allowedEnv(source: Record<string, string | undefined> = process.env): Record<string, string | undefined> {
  // an operator running the CLI through Bedrock / Vertex names the extra variables it needs
  const extra = new Set(
    (source.NOOK_AGENT_ENV_PASS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(source)) {
    if (v === undefined) continue;
    if (EXACT.has(k) || extra.has(k) || PREFIX.some((p) => k.startsWith(p))) out[k] = v;
  }
  return out;
}
