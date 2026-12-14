# syntax=docker/dockerfile:1
# Brain Branch Explorer — one container: REST API + Web UI (web/dist) + SQLite on a volume.

ARG NODE_IMAGE=node:22-bookworm-slim

# ---- Stage 1: build the Web UI -------------------------------------------
FROM ${NODE_IMAGE} AS web-build
WORKDIR /build/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# ---- Stage 2: root production dependencies --------------------------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ---- Stage 3: runtime -------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    BRAIN_DB_PATH=/data/brain.db \
    PORT=4321
WORKDIR /app

COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node src ./src
COPY --from=web-build --chown=node:node /build/web/dist ./web/dist

RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]

# Unprivileged built-in `node` user.
USER node

EXPOSE 4321

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4321)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--experimental-strip-types", "src/api/server.ts"]
