#!/usr/bin/env bash
# NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

# Wrapper macOS/Linux → launcher lintas platform (scripts/dev.mjs)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js belum terpasang. Install dari https://nodejs.org/ lalu coba lagi."
  exit 1
fi

exec node "$ROOT/scripts/dev.mjs" "$@"
