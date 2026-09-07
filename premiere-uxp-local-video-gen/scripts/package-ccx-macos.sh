#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="${1:-$(python3 -c 'import json; print(json.load(open("manifest.json"))["version"])' 2>/dev/null || echo dev)}"
OUT_DIR="$ROOT_DIR/dist"
OUT="$OUT_DIR/local-video-gen-uxp-$VERSION.ccx"

mkdir -p "$OUT_DIR"
rm -f "$OUT"

(
  cd "$ROOT_DIR"
  COPYFILE_DISABLE=1 zip -qr "$OUT" \
    manifest.json \
    index.html \
    index.js \
    auto-zoom.js \
    style.css \
    README.md
)

echo "Built: $OUT"
echo "Install with Creative Cloud Desktop by opening the .ccx, or with scripts/install-ccx-macos.sh."
