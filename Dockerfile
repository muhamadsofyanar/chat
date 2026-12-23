FROM node:24-bookworm-slim AS frontend
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM golang:1.26.11-bookworm AS backend
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY backend/ ./backend/
COPY scripts/lib/license-build.mjs ./scripts/lib/license-build.mjs
COPY --from=frontend /usr/local/bin/node /usr/local/bin/node
RUN mkdir -p /out && node --input-type=module -e "import { buildProtectedGo } from './scripts/lib/license-build.mjs'; buildProtectedGo(process.cwd(), './backend', '/out/wa-server', 'linux');"

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl tzdata ffmpeg poppler-utils && rm -rf /var/lib/apt/lists/* \
    && groupadd -g 10001 chatlop && useradd -u 10001 -g 10001 -m chatlop
WORKDIR /app
COPY --from=backend /out/wa-server /app/wa-server
COPY --from=frontend /src/frontend/dist /app/frontend/dist
RUN mkdir -p /app/data /app/.tmp /home/chatlop/.config && chown -R chatlop:chatlop /app /home/chatlop
ENV GOODWORKS_UPGRADE=1 MEDIA_RETENTION_DAYS=0 HOST=0.0.0.0 PORT=3030 STATIC_DIR=/app/frontend/dist DB_PATH=/app/data/wa-assistant.db TZ=Asia/Jakarta HOME=/home/chatlop XDG_CONFIG_HOME=/home/chatlop/.config GIN_MODE=release APP_ENV=production
USER chatlop
EXPOSE 3030
HEALTHCHECK --interval=30s --timeout=5s --start-period=600s --retries=3 CMD curl -fsS http://127.0.0.1:3030/healthz || exit 1
COPY scripts/coolify-entrypoint.sh /app/coolify-entrypoint.sh
ENTRYPOINT ["/bin/sh", "/app/coolify-entrypoint.sh"]
