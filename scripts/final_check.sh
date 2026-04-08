#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "== NetSentinel Final Checks =="
echo "Root: $ROOT_DIR"

echo ""
echo "[1/4] Node syntax checks..."
node --check backend/server.js
node --check backend/services/packetCapture.js
node --check backend/services/featureAdapter.js
echo "Node checks passed."

echo ""
echo "[2/4] Python model smoke test..."
echo '{"features":[0,1,2,3,4,5,6,7,8,9,10]}' | python3 ml_service/predict.py
echo "ML predict smoke test passed."

echo ""
echo "[3/4] Git status..."
git status --short || true

echo ""
echo "[4/4] Manual browser checks (quick):"
echo "  - /login -> /dashboard"
echo "  - Start capture"
echo "  - /threats history updates"
echo "  - /analytics metrics update"
echo "  - /report draft + export (.md/.json/.csv)"
echo ""
echo "Final checks completed."
