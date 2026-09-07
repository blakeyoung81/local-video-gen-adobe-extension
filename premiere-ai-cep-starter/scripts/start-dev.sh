#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PANEL_PORT="${PANEL_PORT:-4173}"
BACKEND_PORT="${PORT:-8787}"

cleanup() {
  if [[ -n "${BACKEND_PID:-}" ]]; then kill "$BACKEND_PID" 2>/dev/null || true; fi
  if [[ -n "${PANEL_PID:-}" ]]; then kill "$PANEL_PID" 2>/dev/null || true; fi
}
trap cleanup EXIT INT TERM

cd "$ROOT_DIR"
if curl -fsS "http://127.0.0.1:$BACKEND_PORT/health" >/dev/null 2>&1; then
  BACKEND_PID=""
else
  PORT="$BACKEND_PORT" node scripts/mock-backend.js &
  BACKEND_PID="$!"
fi

python3 -m http.server "$PANEL_PORT" &
PANEL_PID="$!"

echo "Panel preview:  http://127.0.0.1:$PANEL_PORT/index.html"
echo "Mock backend:   http://127.0.0.1:$BACKEND_PORT/health"
echo "Press Ctrl+C to stop both."

wait
