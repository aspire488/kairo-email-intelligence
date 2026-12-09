#!/usr/bin/env bash
# Build a genuine Tauri desktop installer. Opening the Vite dev server in a
# browser is NOT a desktop build.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "=================================================="
echo "KAIRO — TAURI 2 DESKTOP BUILD"
echo "=================================================="

echo "[1/3] Building production web assets..."
npm run build

if ! command -v cargo >/dev/null 2>&1; then
  echo "ERROR: cargo not found. Install Rust from https://rustup.rs"
  exit 1
fi

echo "[2/3] Compiling the Tauri binary and bundling installers..."
npx tauri build --bundles nsis

echo "[3/3] Installer output:"
ls -la src-tauri/target/release/bundle/nsis/ || true
