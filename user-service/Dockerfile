# Multi-stage build for the independent User Service. Pinned Bun 1.5.0 Alpine (arm64/amd64).

# Stage 1: install full dependencies and compile NestJS to dist/.
FROM oven/bun:1.5.0-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN bun run build

# Stage 2: production dependencies only (no dev tooling/tests).
FROM oven/bun:1.5.0-alpine AS prod-deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# Stage 3: minimal runtime as non-root user.
FROM oven/bun:1.5.0-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps --chown=bun:bun /app/node_modules ./node_modules
COPY --from=build --chown=bun:bun /app/dist ./dist
COPY --chown=bun:bun package.json ./
USER bun
EXPOSE 4001
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-4001}/health/ready" || exit 1
CMD ["bun", "dist/main.js"]
