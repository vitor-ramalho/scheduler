# Multi-stage build for production
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig*.json nest-cli.json ./
RUN npm ci
COPY src/ src/
RUN npm run build

FROM node:20-alpine AS production
# curl for the healthcheck
RUN apk add --no-cache curl && addgroup -g 1001 -S nodejs && adduser -S scheduler -u 1001
WORKDIR /app
# runtime deps only (dev deps stay in the builder); migrations run from dist/migrations at boot
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder --chown=scheduler:nodejs /app/dist ./dist

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:3000/api/health || exit 1
USER scheduler
EXPOSE 3000
CMD ["node", "dist/main.js"]
