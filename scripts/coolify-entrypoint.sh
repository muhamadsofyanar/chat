#!/bin/sh
set -eu
# Read-only runtime preflight; never print credentials or device identifiers.
fail() { printf '[runtime] preflight failed: %s\n' "$1" >&2; exit 1; }
[ -n "${LICENSE_KEY:-}" ] || fail 'LICENSE_KEY missing'
[ -r /etc/machine-id ] && [ -s /etc/machine-id ] || fail 'system machine-id unavailable'
[ -w /app/data ] || fail 'data directory not writable'
[ -w /home/chatlop/.config ] || fail 'config directory not writable'
[ "${LICENSE_MACHINE_ID_PATH:-}" = /app/data/.license-machine-id ] || fail 'unexpected installation identity path'
if [ -e "$LICENSE_MACHINE_ID_PATH" ]; then
  [ -r "$LICENSE_MACHINE_ID_PATH" ] || fail 'installation identity not readable'
fi
printf '[runtime] preflight OK; starting vendor Linux backend\n'
exec /app/wa-server "$@"
