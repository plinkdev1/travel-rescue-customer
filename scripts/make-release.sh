#!/usr/bin/env bash
# Produce a versioned source ZIP of this repo for the reviewer's local archive.
# Usage: pnpm release   (reads version from package.json)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

SLUG="travel-rescue-customer"
VERSION="$(node -p "require('./package.json').version")"
OUT_DIR="$ROOT/releases"
OUT="$OUT_DIR/${SLUG}-v${VERSION}.zip"

mkdir -p "$OUT_DIR"
rm -f "$OUT"

if ! command -v zip >/dev/null 2>&1; then
  echo "error: 'zip' not found" >&2
  exit 1
fi

# A lean SOURCE archive: runnable code + docs, no heavyweight binaries.
# Excluded for size + correctness:
#  - node_modules / .git / build output / release zips      (regenerable)
#  - .convex + *.sqlite3   → local Convex dev DB + binary    (runtime artifact, ~23M)
#  - demodocs/             → Bounce reference imagery (~13M)  (dev reference + no-Bounce-IP rule)
#  - docs/screenshots/     → showcase PNGs (~9M)             (live on GitHub; keeps the zip downloadable)
# This keeps the delivered ZIP small enough to download reliably; the full repo
# (incl. screenshots) lives on GitHub.
zip -r -q "$OUT" . \
  -x '*/node_modules/*' 'node_modules/*' \
  -x '*/.git/*' '.git/*' \
  -x '*/.turbo/*' '.turbo/*' \
  -x '*/dist/*' '*/.next/*' '*/.expo/*' 'web-build/*' \
  -x '*/.convex/*' '.convex/*' '*.sqlite3' '*.sqlite' \
  -x 'demodocs/*' \
  -x 'docs/screenshots/*' \
  -x 'releases/*' \
  -x '*.log' '.env' '.env.local' '.env.*.local'

echo "Created $OUT ($(du -h "$OUT" | cut -f1))"
