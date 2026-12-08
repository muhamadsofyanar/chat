# ChatLoop / WA Blast AI Assistant v1.11.0
# Satu image berisi: binary Go (API + dashboard), Node 24, FFmpeg, Tini.
# Dipakai Coolify dengan Build Pack = Dockerfile, Ports Exposes = 3030.

# ---------- 1. Lockfile untuk //go:embed ----------
# backend/embeddingruntime/runtime.go meng-embed assets/package-lock.json.
# Zip source master tidak menyertakan file itu, jadi dibuat di sini.
# Kalau repo Anda sudah punya file tersebut, langkah ini tidak menimpanya.
FROM node:24-bookworm-slim AS embedding-lock
WORKDIR /lock
COPY backend/embeddingruntime/assets/package.json ./
RUN npm install --package-lock-only --omit=dev --no-audit --no-fund

# ---------- 2. Build backend Go ----------
FROM golang:1.26 AS backend
ENV CGO_ENABLED=0 GOFLAGS=-mod=mod GOTOOLCHAIN=auto
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY backend ./backend
COPY --from=embedding-lock /lock/package-lock.json /tmp/embedding-package-lock.json
RUN cd backend/embeddingruntime/assets \
 && if [ ! -s package-lock.json ]; then cp /tmp/embedding-package-lock.json package-lock.json; fi \
 && ls -l
RUN go build -trimpath -buildvcs=false -ldflags="-s -w" -o /out/chatloop ./backend

# ---------- 3. Build dashboard (Vite + React) ----------
# Catatan: paket ini tidak membawa package-lock.json, jadi wajib `npm install`
# (bukan `npm ci`). Output build: frontend/dist
FROM node:24-bookworm-slim AS frontend
WORKDIR /src
COPY frontend/package.json ./
RUN npm install --no-audit --no-fund
COPY frontend ./
RUN npm run build

# ---------- 4. Runtime ----------
FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl xz-utils tzdata ffmpeg tini procps \
    && rm -rf /var/lib/apt/lists/*

# Node 24.21.0 = versi yang diharapkan backend/embeddingruntime/node.go.
# Karena Node sudah ada di PATH, worker embedding tidak perlu mengunduh Node
# saat aplikasi pertama kali jalan (lebih cepat & tidak kena timeout 20 menit).
RUN curl -fsSL https://nodejs.org/dist/v24.21.0/node-v24.21.0-linux-x64.tar.xz \
      | tar -xJ -C /usr/local --strip-components=1 --no-same-owner \
 && node --version && npm --version

WORKDIR /app
COPY --from=backend  /out/chatloop /app/chatloop
COPY --from=frontend /src/dist     /app/frontend/dist
RUN mkdir -p /app/data /app/data/config && chmod 700 /app/data

# license/device_unix.go membaca /etc/machine-id sebagai hardware ID.
# Di container file itu kosong, jadi salinannya disimpan di volume /app/data
# agar identitas lisensi tetap sama setiap redeploy (tidak dianggap mesin baru).
RUN printf '%s\n' \
      '#!/bin/sh' \
      'set -e' \
      'if [ ! -s /app/data/machine-id ]; then' \
      '  od -An -tx1 -N16 /dev/urandom | tr -d " \n" > /app/data/machine-id' \
      'fi' \
      'cat /app/data/machine-id > /etc/machine-id 2>/dev/null || true' \
      'exec /app/chatloop "$@"' \
      > /usr/local/bin/start-chatloop \
 && chmod +x /usr/local/bin/start-chatloop

ENV TZ=Asia/Jakarta \
    NO_COLOR=1 \
    PORT=3030 \
    HOST=0.0.0.0 \
    GIN_MODE=release \
    STATIC_DIR=/app/frontend/dist \
    DB_PATH=/app/data/wa-assistant.db \
    LICENSE_MACHINE_ID_PATH=/app/data/.license-machine-id \
    CHATLOOP_EMBEDDING_DIR=/app/data/embeddinggemma-2 \
    XDG_CONFIG_HOME=/app/data/config \
    HOME=/app \
    NPM_CONFIG_CACHE=/app/data/npm-cache

EXPOSE 3030
HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3030/ >/dev/null || exit 1

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/start-chatloop"]
