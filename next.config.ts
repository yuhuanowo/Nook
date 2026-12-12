import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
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

export default nextConfig;
