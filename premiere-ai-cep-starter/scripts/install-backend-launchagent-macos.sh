#!/usr/bin/env bash
set -euo pipefail

LABEL="com.blakeyoung.localvideogen.backend"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG_DIR="$HOME/Library/Logs/LocalVideoGen"
PORT_VALUE="${PORT:-8787}"
HOST_VALUE="${HOST:-127.0.0.1}"
WHISPER_MODEL_PATH_VALUE="${WHISPER_MODEL_PATH:-}"
BROLL_LIBRARY_DIR_VALUE="${BROLL_LIBRARY_DIR:-$HOME/Movies/LocalVideoGen/Broll}"
NODE_BIN=""
for candidate in /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node "$(command -v node || true)"; do
  if [[ -n "$candidate" && -x "$candidate" ]]; then
    NODE_BIN="$candidate"
    break
  fi
done

if [[ -z "$NODE_BIN" ]]; then
  echo "Node.js was not found on PATH. Install Node.js, then rerun this script." >&2
  exit 1
fi

mkdir -p "$HOME/Library/LaunchAgents" "$LOG_DIR"

if launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1; then
  launchctl bootout "gui/$(id -u)" "$PLIST" >/dev/null 2>&1 || true
fi

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE_BIN</string>
    <string>$ROOT_DIR/scripts/mock-backend.js</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>HOST</key>
    <string>$HOST_VALUE</string>
    <key>PORT</key>
    <string>$PORT_VALUE</string>
    <key>WHISPER_MODEL_PATH</key>
    <string>$WHISPER_MODEL_PATH_VALUE</string>
    <key>BROLL_LIBRARY_DIR</key>
    <string>$BROLL_LIBRARY_DIR_VALUE</string>
  </dict>
  <key>WorkingDirectory</key>
  <string>$ROOT_DIR</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>$LOG_DIR/backend.out.log</string>
  <key>StandardErrorPath</key>
  <string>$LOG_DIR/backend.err.log</string>
</dict>
</plist>
EOF

chmod 644 "$PLIST"
launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl kickstart -k "gui/$(id -u)/$LABEL"

echo "Installed backend LaunchAgent: $PLIST"
echo "Backend health: http://$HOST_VALUE:$PORT_VALUE/health"
