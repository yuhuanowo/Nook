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
COPY vendor ./vendor
RUN --mount=type=cache,id=nook-pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store

# ---------- builder: produce .next/standalone ----------
FROM base AS builder
ARG NEXT_PUBLIC_APP_URL=https://study.yuhuanstudio.com
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}
# public (not a secret): the site's Spotify app; empty = each listener pastes their own Client ID
ARG NEXT_PUBLIC_SPOTIFY_CLIENT_ID=
ENV NEXT_PUBLIC_SPOTIFY_CLIENT_ID=${NEXT_PUBLIC_SPOTIFY_CLIENT_ID}
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

# ---------- migrate: one-off DB migration runner (drizzle-kit is a devDependency, so not in the runner) ----------
# Build with `--target migrate`; run once per release with DATABASE_URL set. See docs/DEPLOY.md.
FROM builder AS migrate
CMD ["pnpm", "exec", "drizzle-kit", "migrate"]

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

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/ || exit 1

CMD ["node", "server.js"]
