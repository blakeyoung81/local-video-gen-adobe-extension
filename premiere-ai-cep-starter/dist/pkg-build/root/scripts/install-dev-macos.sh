#!/usr/bin/env bash
set -euo pipefail
EXT_ID="com.blakeyoung.localvideogen"
SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)"
if [[ "${1:-}" == "--system" ]]; then
  DEST_DIR="/Library/Application Support/Adobe/CEP/extensions/$EXT_ID"
  SUDO="sudo"
else
  DEST_DIR="$HOME/Library/Application Support/Adobe/CEP/extensions/$EXT_ID"
  SUDO=""
fi

# Let unsigned CEP panels load during development. Different Premiere versions use different CSXS prefs.
for v in 9 10 11 12 13; do
  defaults write "$HOME/Library/Preferences/com.adobe.CSXS.$v.plist" PlayerDebugMode 1 || true
  defaults write "$HOME/Library/Preferences/com.adobe.CSXS.$v.plist" LogLevel 6 || true
done

$SUDO rm -rf "$DEST_DIR"
$SUDO mkdir -p "$DEST_DIR"
if [[ -n "$SUDO" ]]; then
  rsync -a --delete --exclude dist --exclude '.DS_Store' --exclude '._*' "$SRC_DIR/" "/tmp/$EXT_ID/"
  $SUDO rsync -a --delete "/tmp/$EXT_ID/" "$DEST_DIR/"
  rm -rf "/tmp/$EXT_ID"
else
  rsync -a --delete --exclude dist --exclude '.DS_Store' --exclude '._*' "$SRC_DIR/" "$DEST_DIR/"
fi
$SUDO chmod -R a+rX "$DEST_DIR"

echo "Installed dev panel to: $DEST_DIR"
echo "Restart Premiere Pro, then open Window > Extensions > Local Video Gen."
