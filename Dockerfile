# syntax=docker/dockerfile:1
# ArchCore · 建築學科智能體平台 — zero-dependency Node.js image.
FROM node:24-alpine

ENV NODE_ENV=production \
    PORT=4173 \
    HOST=0.0.0.0 \
    ARCHCORE_DATA_DIR=/data

WORKDIR /app

# No npm dependencies: only the runtime files are copied (see .dockerignore).
COPY package.json server.mjs ./
COPY lib ./lib
COPY data/buildings.mjs data/chapters.mjs data/courses.mjs data/case-pool.mjs ./data/
COPY data/fcu ./data/fcu
COPY public ./public

# Runtime state (users, metrics, feedback, auto-added and owner-added cases, external links,
# dashboard settings incl. the optional NVIDIA API key, signing secret) lives in /data.
RUN mkdir -p /data && chown -R node:node /data /app
USER node
VOLUME ["/data"]
EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=4s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4173) + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.mjs"]
