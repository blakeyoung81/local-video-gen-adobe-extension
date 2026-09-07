#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
UPIA="/Library/Application Support/Adobe/Adobe Desktop Common/RemoteComponents/UPI/UnifiedPluginInstallerAgent/UnifiedPluginInstallerAgent.app/Contents/macOS/UnifiedPluginInstallerAgent"
CCX="${1:-}"

if [[ -z "$CCX" ]]; then
  "$ROOT_DIR/scripts/package-ccx-macos.sh"
  CCX="$(find "$ROOT_DIR/dist" -name 'local-video-gen-uxp-*.ccx' -type f | sort | tail -n 1)"
fi

if [[ ! -f "$UPIA" ]]; then
  echo "UPIA not found at: $UPIA"
  echo "Open the .ccx manually instead: $CCX"
  exit 1
fi

INSTALL_LOG="$("$UPIA" --install "$CCX" 2>&1 || true)"
printf "%s\n" "$INSTALL_LOG"
if printf "%s\n" "$INSTALL_LOG" | grep -Eiq 'failed|status = -|error'; then
  echo
  echo "UPIA rejected this package. For development, load this folder with Adobe UXP Developer Tool."
  echo "For distributable CCX output, package with Adobe UXP Developer Tool, then rerun this script with that .ccx."
  exit 1
fi

"$UPIA" --list all || true

echo
echo "Installed UXP package: $CCX"
echo "Open Premiere Pro, enable Developer Mode in Plugins preferences if needed, then use Window > UXP Plugins > Local Video Gen."
