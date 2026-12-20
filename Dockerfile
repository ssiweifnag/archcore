# syntax=docker/dockerfile:1
# ArchCore — staged PostgreSQL tooling is included; the application still uses
# JSON stores until each domain is explicitly migrated and enabled.
FROM node:24-alpine

ENV NODE_ENV=production \
    PORT=4173 \
    HOST=0.0.0.0 \
    ARCHCORE_DATA_DIR=/data

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY server.mjs ./
COPY lib ./lib
COPY scripts ./scripts
COPY db ./db
COPY data/buildings.mjs data/chapters.mjs data/courses.mjs data/case-pool.mjs ./data/
COPY data/fcu ./data/fcu
COPY public ./public

RUN mkdir -p /data && chown -R node:node /data /app
USER node
VOLUME ["/data"]
EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=4s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4173) + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.mjs"]
