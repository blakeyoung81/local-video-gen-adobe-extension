#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

"$ROOT_DIR/scripts/install-dev-macos.sh"
"$ROOT_DIR/scripts/install-backend-launchagent-macos.sh"
"$ROOT_DIR/scripts/check-install-macos.sh"

echo
echo "Local Video Gen is installed."
echo "Restart Premiere Pro, then open Window > Extensions > Local Video Gen."
