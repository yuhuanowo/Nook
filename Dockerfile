# syntax=docker/dockerfile:1.7

# ---------- base: Node + pnpm via corepack (version pinned by package.json "packageManager") ----------
FROM node:24-alpine AS base
ENV NEXT_TELEMETRY_DISABLED=1 \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /app

# ---------- deps: install all dependencies (dev deps are needed by `next build`) ----------
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY scripts ./scripts
RUN --mount=type=cache,id=nook-pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
# the standalone build leaves node_modules' licence files behind, so every dependency's licence is gathered into one
# file here (`pnpm licenses` reads the store, which is only mounted in this step)
RUN --mount=type=cache,id=nook-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && node scripts/licenses.mjs THIRD_PARTY_LICENSES.txt

# ---------- builder: produce .next/standalone ----------
FROM base AS builder
# the public address of the site (inlined at build time): pass your own, e.g. --build-arg NEXT_PUBLIC_APP_URL=https://nook.example.com
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}
# public (not a secret): the site's Spotify app; empty = each listener pastes their own Client ID
ARG NEXT_PUBLIC_SPOTIFY_CLIENT_ID=
ENV NEXT_PUBLIC_SPOTIFY_CLIENT_ID=${NEXT_PUBLIC_SPOTIFY_CLIENT_ID}
# which commit this image is (shown in /admin → 系統); CI passes github.sha
ARG NOOK_GIT_SHA=
ENV NOOK_GIT_SHA=${NOOK_GIT_SHA}
# everything install produced (node_modules), then the source on top
COPY --from=deps /app ./
COPY . .
RUN pnpm build

# ---------- runner: minimal runtime, non-root. MUST stay the last stage (default build target). ----------
FROM node:24-alpine AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
WORKDIR /app

RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# the server applies these on start (src/instrumentation.ts), so a deploy needs no migration step
COPY --from=builder --chown=nextjs:nodejs /app/drizzle ./drizzle
# `node scripts/grant-admin.mjs <email>` in the container. The server bundles its database driver, so the script's own copy
# of `postgres` (pure JS, no dependencies) is added next to it.
COPY --from=builder --chown=nextjs:nodejs /app/scripts/grant-admin.mjs ./scripts/grant-admin.mjs
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/.pnpm/postgres@*/node_modules/postgres ./node_modules/postgres
# the companion's study skills (loaded by the Agent SDK as a local plugin)
COPY --from=builder --chown=nextjs:nodejs /app/agent-plugin ./agent-plugin
# Nook's licence, the notices for fonts and data, and the licences of every package in the image
COPY --from=builder --chown=nextjs:nodejs /app/LICENSE /app/THIRD_PARTY_NOTICES.md /app/THIRD_PARTY_LICENSES.txt ./
COPY --from=builder --chown=nextjs:nodejs /app/licenses ./licenses

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
