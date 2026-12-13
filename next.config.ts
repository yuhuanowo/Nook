import type { NextConfig } from "next";
import { execSync } from "node:child_process";
import createNextIntlPlugin from "next-intl/plugin";

// next-intl without i18n routing: server code gets the language from src/i18n/request.ts
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// which build this is, for /admin → 系統: CI passes the commit (NOOK_GIT_SHA); locally git knows it
const gitSha = (() => {
  if (process.env.NOOK_GIT_SHA) return process.env.NOOK_GIT_SHA;
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "";
  }
})();

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  env: { NOOK_BUILD_SHA: gitSha, NOOK_BUILD_TIME: new Date().toISOString() },
  partialPrefetching: true,
  output: "standalone",
  devIndicators: false,
  // Let phones on the LAN load dev resources (HMR, chunks).
  allowedDevOrigins: ["127.0.0.1", "192.168.*.*", "10.*.*.*", "*.local"], // 127.0.0.1: Spotify rejects localhost redirect URIs
  // the Agent SDK spawns its bundled Claude Code binary: keep it external and ship its files
  serverExternalPackages: ["@anthropic-ai/claude-agent-sdk", "@napi-rs/canvas", "unpdf", "tesseract.js", "tesseract.js-core"],
  // (every companion route may start it: turns, nudges, distillation, branching), plus the study-skills plugin
  outputFileTracingIncludes: {
    "/api/agent": ["./node_modules/@anthropic-ai/claude-agent-sdk/**/*", "./node_modules/.pnpm/@anthropic-ai+claude-agent-sdk*/**/*", "./agent-plugin/**/*"],
    // study materials: the local OCR engine (WebAssembly worker) and its Chinese/English models
    "/api/study/**": [
      "./node_modules/tesseract.js/**/*",
      "./node_modules/tesseract.js-core/**/*",
      "./node_modules/.pnpm/tesseract.js*/**/*",
      "./node_modules/@tesseract.js-data/*/4.0.0_best_int/*",
      "./node_modules/.pnpm/@tesseract.js-data*/node_modules/@tesseract.js-data/*/4.0.0_best_int/*",
      "./node_modules/.pnpm/@tesseract.js-data*/node_modules/@tesseract.js-data/*/package.json",
    ],
    "/api/agent/**": ["./node_modules/@anthropic-ai/claude-agent-sdk/**/*", "./node_modules/.pnpm/@anthropic-ai+claude-agent-sdk*/**/*", "./agent-plugin/**/*"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
