# Multi-stage production Dockerfile for FleetOps Fastify Backend
FROM node:22-alpine AS builder

WORKDIR /app

# Enable pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Copy root workspace configurations and contracts
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/contracts/ ./packages/contracts/
COPY apps/api/package.json ./apps/api/

# Install dependencies
RUN pnpm install --frozen-lockfile --filter @fleetops/api...

# Copy source code and build
COPY apps/api/ ./apps/api/
RUN pnpm --filter @fleetops/contracts build
RUN pnpm --filter @fleetops/api build

# Production runner stage
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production \
    PORT=4000 \
    HOST=0.0.0.0

RUN corepack enable && corepack prepare pnpm@latest --activate

# Install curl for health check
RUN apk add --no-cache curl

# Copy workspace root files and contracts
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/contracts/dist ./packages/contracts/dist
COPY apps/api/package.json ./apps/api/

# Install production dependencies only
RUN pnpm install --prod --frozen-lockfile --filter @fleetops/api...

# Copy compiled output from builder
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/drizzle ./apps/api/drizzle

# Create non-root user
RUN addgroup -g 10001 fleetops && \
    adduser -D -u 10001 -G fleetops fleetops && \
    chown -R fleetops:fleetops /app

USER fleetops

EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:4000/api/v1/health || exit 1

CMD ["node", "apps/api/dist/server.js"]
