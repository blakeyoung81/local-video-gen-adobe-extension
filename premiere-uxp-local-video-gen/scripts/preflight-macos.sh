#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
FAILURES=0

pass() { printf "OK   %s\n" "$1"; }
fail() { printf "FAIL %s\n" "$1"; FAILURES=$((FAILURES + 1)); }
check() {
  local label="$1"
  shift
  if "$@" >/dev/null 2>&1; then pass "$label"; else fail "$label"; fi
}

echo "Local Video Gen UXP preflight"
echo

check "manifest JSON" python3 -m json.tool "$ROOT_DIR/manifest.json"
check "index JavaScript parses" node --check "$ROOT_DIR/index.js"
check "auto zoom JavaScript parses" node --check "$ROOT_DIR/auto-zoom.js"

if command -v xmllint >/dev/null 2>&1; then
  check "index HTML parses" xmllint --html --noout "$ROOT_DIR/index.html"
fi

for script in "$ROOT_DIR"/scripts/*.sh; do
  check "shell syntax $(basename "$script")" bash -n "$script"
done

python3 - "$ROOT_DIR/manifest.json" <<'PY' || FAILURES=$((FAILURES + 1))
import json, sys
manifest = json.load(open(sys.argv[1]))
assert manifest["manifestVersion"] == 5
assert manifest["host"]["app"] == "premierepro"
assert manifest["host"]["minVersion"] >= "25.6.0"
assert manifest["entrypoints"][0]["type"] == "panel"
assert manifest["requiredPermissions"]["network"]
assert manifest["requiredPermissions"]["localFileSystem"] in ("request", "fullAccess", "plugin")
print("OK   manifest Premiere UXP contract")
PY

if [[ "$FAILURES" -gt 0 ]]; then
  echo
  echo "$FAILURES UXP preflight check(s) failed."
  exit 1
fi

echo
echo "UXP preflight passed."
