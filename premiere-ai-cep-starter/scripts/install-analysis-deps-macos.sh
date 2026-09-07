#!/usr/bin/env bash
set -euo pipefail

MODEL_NAME="${1:-base.en}"
MODEL_DIR="${WHISPER_MODEL_DIR:-$HOME/Library/Application Support/LocalVideoGen/models}"

if ! command -v brew >/dev/null 2>&1; then
  echo "Homebrew is required for this installer."
  echo "Install Homebrew first: https://brew.sh"
  exit 1
fi

echo "Installing ffmpeg and whisper.cpp..."
brew install ffmpeg whisper-cpp

mkdir -p "$MODEL_DIR"
MODEL_PATH="$MODEL_DIR/ggml-$MODEL_NAME.bin"
if [[ ! -f "$MODEL_PATH" ]]; then
  echo "Downloading Whisper model: $MODEL_NAME"
  curl -L --fail --progress-bar \
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-$MODEL_NAME.bin" \
    -o "$MODEL_PATH"
fi

launchctl setenv WHISPER_MODEL_PATH "$MODEL_PATH" || true
echo
echo "Installed analysis dependencies."
echo "Whisper model: $MODEL_PATH"
echo
echo "Restart the Local Video Gen backend so the LaunchAgent sees WHISPER_MODEL_PATH:"
echo "  ./scripts/install-backend-launchagent-macos.sh"
