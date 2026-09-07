#!/usr/bin/env bash
set -euo pipefail

EXT_ID="com.blakeyoung.localvideogen"
BACKEND_LABEL="com.blakeyoung.localvideogen.backend"
USER_CEP_DEST="$HOME/Library/Application Support/Adobe/CEP/extensions/$EXT_ID"
SYSTEM_CEP_DEST="/Library/Application Support/Adobe/CEP/extensions/$EXT_ID"
if [[ -f "$USER_CEP_DEST/index.html" ]]; then
  CEP_DEST="$USER_CEP_DEST"
else
  CEP_DEST="$SYSTEM_CEP_DEST"
fi
BACKEND_URL="${BACKEND_URL:-http://127.0.0.1:8787/health}"
FAILURES=0

check() {
  local label="$1"
  shift
  if "$@" >/dev/null 2>&1; then
    printf "OK   %s\n" "$label"
  else
    printf "MISS %s\n" "$label"
    FAILURES=$((FAILURES + 1))
  fi
}

check "CEP extension installed at $CEP_DEST" test -f "$CEP_DEST/index.html"
check "CEP manifest installed" test -f "$CEP_DEST/CSXS/manifest.xml"
check "CEP host bridge installed" test -f "$CEP_DEST/jsx/host.jsx"
check "Backend LaunchAgent plist" test -f "$HOME/Library/LaunchAgents/$BACKEND_LABEL.plist"
check "Backend LaunchAgent loaded" launchctl print "gui/$(id -u)/$BACKEND_LABEL"

for v in 9 10 11 12 13; do
  if defaults read "$HOME/Library/Preferences/com.adobe.CSXS.$v.plist" PlayerDebugMode >/dev/null 2>&1; then
    printf "OK   CSXS.%s debug preference present\n" "$v"
  fi
done

BACKEND_READY=0
if command -v curl >/dev/null 2>&1; then
  for _ in 1 2 3 4 5 6 7 8; do
    if curl -fsS "$BACKEND_URL" >/dev/null 2>&1; then
      BACKEND_READY=1
      break
    fi
    sleep 0.5
  done
fi

if [[ "$BACKEND_READY" -eq 1 ]]; then
  printf "OK   Backend health %s\n" "$BACKEND_URL"
else
  printf "MISS Backend health %s\n" "$BACKEND_URL"
  FAILURES=$((FAILURES + 1))
fi

if [[ "$FAILURES" -gt 0 ]]; then
  echo
  echo "$FAILURES install check(s) failed."
  exit 1
fi

echo
echo "Install checks passed."
