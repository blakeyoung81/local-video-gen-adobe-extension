#!/usr/bin/env bash
set -euo pipefail

EXT_ID="com.blakeyoung.localvideogen"
BACKEND_LABEL="com.blakeyoung.localvideogen.backend"
CEP_DEST_USER="$HOME/Library/Application Support/Adobe/CEP/extensions/$EXT_ID"
BACKEND_PLIST="$HOME/Library/LaunchAgents/$BACKEND_LABEL.plist"

if launchctl print "gui/$(id -u)/$BACKEND_LABEL" >/dev/null 2>&1; then
  launchctl bootout "gui/$(id -u)" "$BACKEND_PLIST" >/dev/null 2>&1 || true
fi

rm -f "$BACKEND_PLIST"
rm -rf "$CEP_DEST_USER"

echo "Removed user CEP extension: $CEP_DEST_USER"
echo "Removed backend LaunchAgent: $BACKEND_PLIST"
echo "Restart Premiere Pro if it was open."
