#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "== NetSentinel Demo Start =="
echo "Project root: $ROOT_DIR"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is not installed."
  exit 1
fi

echo "Node version: $(node -v)"

if [ ! -d "node_modules" ]; then
  echo "node_modules not found. Installing dependencies..."
  npm install
fi

if [ -z "${MONGO_URI:-}" ]; then
  echo "MONGO_URI not set. Backend will use default local MongoDB URI."
  echo "For Atlas, run:"
  echo "  export MONGO_URI='mongodb+srv://<user>:<password>@<cluster>/netsentinel-auth?retryWrites=true&w=majority'"
fi

if [ -z "${CAPTURE_INTERFACE:-}" ]; then
  echo "CAPTURE_INTERFACE not set. Default interface en0 will be used."
  echo "To override:"
  echo "  export CAPTURE_INTERFACE='en0'"
fi

if command -v tshark >/dev/null 2>&1; then
  echo "tshark detected at: $(command -v tshark)"
elif [ -x "/Applications/Wireshark.app/Contents/MacOS/tshark" ]; then
  echo "tshark detected in Wireshark.app"
else
  echo "Warning: tshark not found. Live capture may fail on this machine."
fi

echo "Starting backend on http://localhost:${PORT:-8000}"
node backend/server.js
