#!/usr/bin/env bash
# Build genuine Android artifacts: a debug APK (installable) and a release
# bundle. A web build alone is NOT an Android build.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "=================================================="
echo "KAIRO — CAPACITOR ANDROID BUILD"
echo "=================================================="

echo "[1/3] Building production web assets..."
npm run build

if [ ! -f "android/gradlew" ]; then
  echo "ERROR: android/gradlew is missing; the Capacitor Android platform is not installed."
  echo "       Run: npx cap add android"
  exit 1
fi

echo "[2/3] Syncing web assets into the native project..."
npx cap sync android

echo "[3/3] Compiling APK and AAB with Gradle..."
(
  cd android
  chmod +x gradlew
  ./gradlew assembleDebug bundleRelease
)

echo "Artifacts:"
ls -la android/app/build/outputs/apk/debug/ || true
ls -la android/app/build/outputs/bundle/release/ || true
