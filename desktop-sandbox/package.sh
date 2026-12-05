#!/usr/bin/env bash
# Packages the desktop sandbox for Windows, macOS (Apple silicon and Intel) and Linux.
#
#   desktop-sandbox/package.sh <build-dir>
#
# <build-dir> must hold:
#   apps/<id>/           static builds of every app, pointed at http://127.0.0.1:47210
#   seed-data/           a stopped, seeded sandbox backend (sqlite + storage)
#   sandbox.json         {"instanceName": "...", "instanceSecret": "..."} for that data
#   dl/electron-<platform>.zip and dl/backend-<target>.zip
# Writes <build-dir>/out/Travel-Rescue-Sandbox-<platform>.zip — unzip, double-click, done.
set -euo pipefail
B="$(cd "$1" && pwd)"
HERE="$(cd "$(dirname "$0")" && pwd)"
NAME="$(node -e "console.log((JSON.parse(require('fs').readFileSync(process.argv[1])).brand||{name:'Travel Rescue'}).name+' Sandbox')" "$B/sandbox.json")"
SLUG="$(echo "$NAME" | tr ' ' '-')"
OUT="$B/out"; rm -rf "$OUT"; mkdir -p "$OUT"

payload() { # $1 = destination app folder, $2 = backend zip target, $3 = backend file name
  local dest="$1"
  mkdir -p "$dest/backend"
  cp "$HERE/main.js" "$dest/"
  node -e 'const [src, out, name] = process.argv.slice(1); const p = JSON.parse(require("fs").readFileSync(src)); p.name = name.toLowerCase().replace(/[^a-z0-9]+/g, "-"); p.productName = name; require("fs").writeFileSync(out, JSON.stringify(p, null, 2));' "$HERE/package.json" "$dest/package.json" "$NAME"
  cp -r "$HERE/launcher" "$dest/launcher"
  [ -d "$B/launcher-img" ] && cp "$B/launcher-img/"* "$dest/launcher/img/"
  cp -r "$B/apps" "$dest/apps"
  cp -r "$B/seed-data" "$dest/data"
  cp "$B/sandbox.json" "$dest/sandbox.json"
  local tmp; tmp="$(mktemp -d)"
  unzip -q "$B/dl/backend-$2.zip" -d "$tmp"
  cp "$tmp/$3" "$dest/backend/$3"; chmod +x "$dest/backend/$3" || true
  rm -rf "$tmp"
}

# Windows — a folder with "Travel Rescue Sandbox.exe".
W="$OUT/win/$NAME"; mkdir -p "$W"
unzip -q "$B/dl/electron-win32-x64.zip" -d "$W"
mv "$W/electron.exe" "$W/$NAME.exe"
payload "$W/resources/app" x86_64-pc-windows-msvc convex-local-backend.exe
(cd "$OUT/win" && zip -qr -9 "$OUT/$SLUG-Windows.zip" "$NAME")

# macOS — "Travel Rescue Sandbox.app", one per chip.
for arch in arm64 x64; do
  target=$([ $arch = arm64 ] && echo aarch64-apple-darwin || echo x86_64-apple-darwin)
  M="$OUT/mac-$arch"; mkdir -p "$M"
  (cd "$M" && unzip -q "$B/dl/electron-darwin-$arch.zip")
  mv "$M/Electron.app" "$M/$NAME.app"
  plist="$M/$NAME.app/Contents/Info.plist"
  sed -i "s#<string>Electron</string>#<string>$NAME</string>#g" "$plist"
  payload "$M/$NAME.app/Contents/Resources/app" "$target" convex-local-backend
  label=$([ $arch = arm64 ] && echo "Mac-Apple-silicon" || echo "Mac-Intel")
  (cd "$M" && zip -qry -9 "$OUT/$SLUG-$label.zip" "$NAME.app")
done

# Linux — used to test the package in CI and in the cloud workspace.
if [ -f "$B/dl/electron-linux-x64.zip" ]; then
  X="$OUT/linux/$NAME"; mkdir -p "$X"
  unzip -q "$B/dl/electron-linux-x64.zip" -d "$X"
  mv "$X/electron" "$X/travel-rescue-sandbox"
  D="$X/resources/app"; mkdir -p "$D/backend"
  cp "$HERE/main.js" "$D/"; node -e 'const [src, out, name] = process.argv.slice(1); const p = JSON.parse(require("fs").readFileSync(src)); p.name = name.toLowerCase().replace(/[^a-z0-9]+/g, "-"); p.productName = name; require("fs").writeFileSync(out, JSON.stringify(p, null, 2));' "$HERE/package.json" "$D/package.json" "$NAME"; cp -r "$HERE/launcher" "$D/launcher"; [ -d "$B/launcher-img" ] && cp "$B/launcher-img/"* "$D/launcher/img/"; cp -r "$B/apps" "$D/apps"
  cp -r "$B/seed-data" "$D/data"; cp "$B/sandbox.json" "$D/sandbox.json"
  cp "${LINUX_BACKEND:?set LINUX_BACKEND to a Linux convex-local-backend}" "$D/backend/convex-local-backend"; chmod +x "$D/backend/convex-local-backend"
fi
ls -la "$OUT"/*.zip
