#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
UXP_DIR="$(cd "$ROOT_DIR/../premiere-uxp-local-video-gen" 2>/dev/null && pwd || true)"
EXT_ID="com.blakeyoung.localvideogen"
CEP_DEST="$HOME/Library/Application Support/Adobe/CEP/extensions/$EXT_ID"
BACKEND_URL="${BACKEND_URL:-http://127.0.0.1:8787/health}"
PREVIEW_URL="${PREVIEW_URL:-http://127.0.0.1:4173/index.html}"
FAILURES=0

pass() {
  printf "OK   %s\n" "$1"
}

warn() {
  printf "WARN %s\n" "$1"
}

fail() {
  printf "FAIL %s\n" "$1"
  FAILURES=$((FAILURES + 1))
}

run_check() {
  local label="$1"
  shift
  if "$@" >/dev/null 2>&1; then
    pass "$label"
  else
    fail "$label"
  fi
}

echo "Local Video Gen preflight"
echo

run_check "Panel JavaScript parses" node --check "$ROOT_DIR/js/main.js"
run_check "CEP host bridge parses" bash -c 'node --input-type=commonjs --check < "$1"' _ "$ROOT_DIR/jsx/host.jsx"
run_check "CSInterface shim parses" node --check "$ROOT_DIR/lib/CSInterface.js"
run_check "Mock backend parses" node --check "$ROOT_DIR/scripts/mock-backend.js"
run_check "Workflow smoke tester parses" node --check "$ROOT_DIR/scripts/smoke-test-workflows.js"

for script in "$ROOT_DIR"/scripts/*.sh; do
  run_check "Shell syntax $(basename "$script")" bash -n "$script"
done

if command -v xmllint >/dev/null 2>&1; then
  run_check "CEP manifest XML" xmllint --noout "$ROOT_DIR/CSXS/manifest.xml"
  run_check "CEP debug XML" xmllint --noout "$ROOT_DIR/.debug"
else
  warn "xmllint not installed; skipped XML validation"
fi

if [[ -n "$UXP_DIR" && -d "$UXP_DIR" ]]; then
  run_check "UXP panel JavaScript parses" node --check "$UXP_DIR/index.js"
  run_check "UXP auto zoom JavaScript parses" node --check "$UXP_DIR/auto-zoom.js"
  run_check "UXP manifest JSON" python3 -m json.tool "$UXP_DIR/manifest.json"
else
  warn "UXP scaffold not found; skipped UXP checks"
fi

"$ROOT_DIR/scripts/check-install-macos.sh" || FAILURES=$((FAILURES + 1))
"$ROOT_DIR/scripts/smoke-test-workflows.js" || FAILURES=$((FAILURES + 1))

if [[ -d "$CEP_DEST" ]]; then
  diff_output="$(COPYFILE_DISABLE=1 rsync -ani --delete --exclude dist --exclude '.DS_Store' --exclude '._*' "$ROOT_DIR/" "$CEP_DEST/" || true)"
  if [[ -z "$diff_output" ]]; then
    pass "Installed CEP folder matches source"
  else
    fail "Installed CEP folder differs from source; rerun ./scripts/install-dev-macos.sh"
    printf "%s\n" "$diff_output" | sed -n '1,40p'
  fi
else
  fail "Installed CEP folder missing at $CEP_DEST"
fi

if command -v curl >/dev/null 2>&1; then
  if curl -fsS "$BACKEND_URL" >/dev/null 2>&1; then
    pass "Backend health URL reachable"
  else
    fail "Backend health URL not reachable"
  fi

  if curl -fsS "$PREVIEW_URL" >/dev/null 2>&1; then
    pass "Browser preview URL reachable"
  else
    warn "Browser preview URL not reachable; run ./scripts/start-dev.sh for browser preview"
  fi
else
  warn "curl not installed; skipped backend and preview URL probes"
fi

if command -v curl >/dev/null 2>&1 && curl -fsS "${BACKEND_URL%/health}/health" >/tmp/local-video-gen-health.json 2>/dev/null; then
  if python3 - <<'PY' /tmp/local-video-gen-health.json
import json, sys
data=json.load(open(sys.argv[1]))
cap=data.get("capabilities", {})
missing=[name for name in ("ffmpeg", "ffprobe", "whisper") if not cap.get(name)]
if missing:
    print("Missing analysis capabilities: " + ", ".join(missing))
    sys.exit(2)
PY
  then
    pass "Analysis dependencies available"
  else
    warn "Install analysis dependencies for real transcription: ./scripts/install-analysis-deps-macos.sh"
  fi
fi

echo
if [[ "$FAILURES" -gt 0 ]]; then
  echo "$FAILURES preflight check(s) failed."
  exit 1
fi

echo "Preflight passed."
