#!/usr/bin/env bash
# iOS artifacts require macOS with Xcode. This script never pretends to produce
# an archive on other platforms.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "=================================================="
echo "KAIRO — CAPACITOR iOS BUILD"
echo "=================================================="

echo "[1/3] Building production web assets..."
npm run build

if [ "$(uname -s)" != "Darwin" ]; then
  echo "ERROR: iOS builds require macOS with Xcode 15+. This host is $(uname -s)."
  echo "       No iOS artifact was produced."
  exit 1
fi

if ! command -v xcodebuild >/dev/null 2>&1; then
  echo "ERROR: xcodebuild not found. Install Xcode 15+."
  exit 1
fi

echo "[2/3] Syncing web assets into the native project..."
npx cap sync ios

echo "[3/3] Building an unsigned archive..."
cd ios/App
xcodebuild -workspace App.xcworkspace -scheme App \
  -archivePath build/KAIRO.xcarchive archive CODE_SIGNING_ALLOWED=NO

echo "Archive: ios/App/build/KAIRO.xcarchive"
