#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
case "${1:-start}" in
  start|play|smoke|test-live|stop) ;;
  *) echo 'Usage: backend/dev.sh [start|play|smoke|test-live|stop]' >&2; exit 2 ;;
esac
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)'; then
  echo 'Install Node.js 24 or newer.' >&2; exit 1
fi
if [[ ! -x node_modules/.bin/deno || ! -d node_modules/pg || package-lock.json -nt node_modules/.package-lock.json ]]; then npm ci; fi
if [[ ${1:-start} == start && ( ! -x ../node_modules/.bin/next || ../package-lock.json -nt ../node_modules/.package-lock.json ) ]]; then (cd .. && npm ci); fi
exec node local/dev.mjs "${1:-start}"
