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

/*
 * Security headers. The CSP lists only what the app loads: the music providers' players and scripts, Spotify's API,
 * the place search. Inline scripts stay allowed because partial prerendering inlines the page's own bootstrap
 * (a nonce would make every page dynamic); the rest of the policy (no foreign scripts, no plugins, no framing,
 * same-site forms and base) is what carries it. NOOK_CSP=report-only logs violations without blocking, NOOK_CSP=off drops it.
 */
const dev = process.env.NODE_ENV !== "production";
const csp = [
  "default-src 'self'",
  // cloudflareinsights: a site behind Cloudflare can have its Web Analytics beacon injected
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""} https://sdk.scdn.co https://open.spotify.com https://*.spotifycdn.com https://www.youtube.com https://w.soundcloud.com https://static.cloudflareinsights.com`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' https: data: blob:",
  "media-src 'self' blob: https:",
  "frame-src https://open.spotify.com https://sdk.scdn.co https://www.youtube.com https://www.youtube-nocookie.com https://w.soundcloud.com https://embed.music.apple.com https://music.163.com",
  `connect-src 'self' https://api.spotify.com https://accounts.spotify.com https://open.spotify.com https://*.spotify.com wss://*.spotify.com https://*.scdn.co https://*.spotifycdn.com https://cloudflareinsights.com${dev ? " ws: wss:" : ""}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");
const cspMode = process.env.NOOK_CSP ?? "enforce";
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // what the app never asks for is off; the embedded players keep autoplay, DRM, fullscreen and picture-in-picture
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(self), geolocation=(self), payment=(), usb=(), serial=(), hid=(), bluetooth=(), midi=(), display-capture=(), accelerometer=(), gyroscope=(), magnetometer=()",
  },
  ...(cspMode === "off" ? [] : [{ key: cspMode === "report-only" ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy", value: csp }]),
];

const nextConfig: NextConfig = {
  // measuring builds: NEXT_DIST_DIR=.next-perf keeps them out of the shared dev server's .next
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  /* config options here */
  cacheComponents: true,
  // no generated AGENTS.md in the repository
  agentRules: false,
  // NOOK_SKIP_TYPECHECK=1: measuring builds only (tsc runs separately)
  ...(process.env.NOOK_SKIP_TYPECHECK === "1" ? { typescript: { ignoreBuildErrors: true } } : {}),
  // NOOK_SOURCEMAPS=1: browser source maps, to see which modules weigh what in a chunk (measuring only)
  productionBrowserSourceMaps: process.env.NOOK_SOURCEMAPS === "1",
  env: { NOOK_BUILD_SHA: gitSha, NOOK_BUILD_TIME: new Date().toISOString(), NOOK_E2E: process.env.NOOK_E2E === "1" ? "1" : "" },
  partialPrefetching: true,
  output: "standalone",
  devIndicators: false,
  // Let phones on the LAN load dev resources (HMR, chunks).
  allowedDevOrigins: ["127.0.0.1", "192.168.*.*", "10.*.*.*", "*.local"], // 127.0.0.1: Spotify rejects localhost redirect URIs
  // the Agent SDK spawns its bundled Claude Code binary: keep it external and ship its files
  // pdfkit reads its own data files at run time, and MathJax is big: both are loaded from node_modules as they are
  serverExternalPackages: [
    "@anthropic-ai/claude-agent-sdk",
    "@napi-rs/canvas",
    "unpdf",
    "tesseract.js",
    "tesseract.js-core",
    "pdfkit",
    "mathjax-full",
    "svg-to-pdfkit",
    "quickjs-emscripten-core",
    "@jitl/quickjs-wasmfile-release-sync",
  ],
  // (every companion route may start it: turns, nudges, distillation, branching), plus the study-skills plugin
  // never runtime files: a route whose paths the tracer can't follow (the companion's workspace walks a folder)
  // would otherwise take the whole repository into the image
  outputFileTracingExcludes: {
    "*": ["./tests/**/*", "./docs/**/*", "./assets-src/**/*", "./.github/**/*", "./.claude/**/*", "./*.md", "./Dockerfile", "./docker-compose.yml"],
  },
  outputFileTracingIncludes: {
    "/api/week-card": ["./server-assets/fonts/NotoSansTC-Bold.ttf"],
    // the bundled Chinese font: PDFs the companion makes, and the week card
    "/api/agent": [
      "./server-assets/fonts/**/*",
      "./node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/data/**/*",
      // the code sandbox (QuickJS as WebAssembly)
      "./node_modules/.pnpm/@jitl+quickjs-wasmfile-release-sync@*/node_modules/@jitl/quickjs-wasmfile-release-sync/dist/*",
      "./node_modules/@anthropic-ai/claude-agent-sdk/**/*",
      "./node_modules/.pnpm/@anthropic-ai+claude-agent-sdk*/**/*",
      "./agent-plugin/**/*",
    ],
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
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    // the browser never bundles both message catalogues: see src/i18n/catalog.ts
    resolveAlias: { "@/i18n/catalog-server": { browser: "./src/i18n/catalog-browser.ts" } },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
