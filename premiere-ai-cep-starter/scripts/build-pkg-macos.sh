#!/usr/bin/env bash
set -euo pipefail
export COPYFILE_DISABLE=1
export COPY_EXTENDED_ATTRIBUTES_DISABLE=1
VERSION="${1:-0.5.3}"
EXT_ID="com.blakeyoung.localvideogen"
BACKEND_LABEL="com.blakeyoung.localvideogen.backend"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BUILD_DIR="$ROOT_DIR/dist/pkg-build"
OUT="$ROOT_DIR/dist/local-video-gen-$VERSION.pkg"
INSTALL_LOCATION="/Library/Application Support/Adobe/CEP/extensions/$EXT_ID"

rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/root"
mkdir -p "$BUILD_DIR/scripts"
mkdir -p "$ROOT_DIR/dist"
COPYFILE_DISABLE=1 rsync -a --delete \
  --exclude dist \
  --exclude '.DS_Store' \
  --exclude '._*' \
  "$ROOT_DIR/" "$BUILD_DIR/root/"
xattr -cr "$BUILD_DIR/root" 2>/dev/null || true
find "$BUILD_DIR/root" -name '._*' -delete

cat > "$BUILD_DIR/scripts/postinstall" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

EXT_ID="com.blakeyoung.localvideogen"
BACKEND_LABEL="com.blakeyoung.localvideogen.backend"
EXT_DIR="/Library/Application Support/Adobe/CEP/extensions/$EXT_ID"

CONSOLE_USER="$(stat -f '%Su' /dev/console 2>/dev/null || true)"
if [[ -z "$CONSOLE_USER" || "$CONSOLE_USER" == "root" ]]; then
  CONSOLE_USER="${SUDO_USER:-}"
fi
if [[ -z "$CONSOLE_USER" || "$CONSOLE_USER" == "root" ]]; then
  echo "Could not resolve the logged-in user; skipping user LaunchAgent setup."
  exit 0
fi

USER_UID="$(id -u "$CONSOLE_USER")"
USER_HOME="$(dscl . -read "/Users/$CONSOLE_USER" NFSHomeDirectory 2>/dev/null | awk '{print $2}')"
if [[ -z "$USER_HOME" || ! -d "$USER_HOME" ]]; then
  USER_HOME="$(eval echo "~$CONSOLE_USER")"
fi

chmod -R a+rX "$EXT_DIR" || true
find "$EXT_DIR" -name '._*' -delete 2>/dev/null || true
rm -rf "$USER_HOME/Library/Application Support/Adobe/CEP/extensions/$EXT_ID" || true

for v in 9 10 11 12 13; do
  touch "$USER_HOME/Library/Preferences/com.adobe.CSXS.$v.plist" || true
  chown "$CONSOLE_USER" "$USER_HOME/Library/Preferences/com.adobe.CSXS.$v.plist" || true
  sudo -u "$CONSOLE_USER" defaults write "$USER_HOME/Library/Preferences/com.adobe.CSXS.$v.plist" PlayerDebugMode 1 || true
  sudo -u "$CONSOLE_USER" defaults write "$USER_HOME/Library/Preferences/com.adobe.CSXS.$v.plist" LogLevel 6 || true
done

PLIST="$USER_HOME/Library/LaunchAgents/$BACKEND_LABEL.plist"
LOG_DIR="$USER_HOME/Library/Logs/LocalVideoGen"
mkdir -p "$USER_HOME/Library/LaunchAgents" "$LOG_DIR"
chown -R "$CONSOLE_USER" "$USER_HOME/Library/LaunchAgents" "$LOG_DIR"

cat > "$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$BACKEND_LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>-lc</string>
    <string>NODE_BIN=""; for candidate in /opt/homebrew/bin/node /usr/local/bin/node /Applications/Codex.app/Contents/Resources/node node; do if command -v "\$candidate" >/dev/null 2>&amp;1; then NODE_BIN="\$(command -v "\$candidate")"; break; fi; done; if [[ -z "\$NODE_BIN" ]]; then echo "Node.js was not found. Install Node.js or set your backend endpoint to a remote/Tailscale runner."; exit 1; fi; exec "\$NODE_BIN" "$EXT_DIR/scripts/mock-backend.js"</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>HOST</key>
    <string>127.0.0.1</string>
    <key>PORT</key>
    <string>8787</string>
    <key>WHISPER_MODEL_PATH</key>
    <string>$USER_HOME/Library/Application Support/LocalVideoGen/models/ggml-base.en.bin</string>
    <key>BROLL_LIBRARY_DIR</key>
    <string>$USER_HOME/Movies/LocalVideoGen/Broll</string>
  </dict>
  <key>WorkingDirectory</key>
  <string>$EXT_DIR</string>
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
PLIST_EOF

chown "$CONSOLE_USER" "$PLIST"
chmod 644 "$PLIST"

launchctl bootout "gui/$USER_UID" "$PLIST" >/dev/null 2>&1 || true
launchctl bootstrap "gui/$USER_UID" "$PLIST" >/dev/null 2>&1 || true
launchctl kickstart -k "gui/$USER_UID/$BACKEND_LABEL" >/dev/null 2>&1 || true
EOF
chmod +x "$BUILD_DIR/scripts/postinstall"

COPYFILE_DISABLE=1 pkgbuild --root "$BUILD_DIR/root" \
  --identifier "$EXT_ID" \
  --version "$VERSION" \
  --install-location "$INSTALL_LOCATION" \
  --scripts "$BUILD_DIR/scripts" \
  --filter '/\._[^/]*$' \
  --filter '/\.DS_Store$' \
  --ownership recommended \
  "$OUT"

echo "Built: $OUT"
echo "This unsigned package installs the CEP panel and attempts to start the local backend LaunchAgent."
echo "Sign/notarize later if distributing outside your own machine."
