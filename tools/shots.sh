#!/bin/sh
# Render the game's own screenshot scenes (game/index.html?shot=...) with headless Chrome and save
# them as JPEGs under screenshots/ (the dossier caps each file at 256 KiB; the first by name is the cover).
# macOS: needs Google Chrome and sips. Usage: sh tools/shots.sh
set -e
cd "$(dirname "$0")/.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
TMP="$(mktemp -d)"
mkdir -p screenshots
rm -f screenshots/*.jpg screenshots/*.png
for pair in 1-battle:battle 2-volley:skill 3-title:title 4-victory:victory; do
  name="${pair%%:*}"; scene="${pair##*:}"
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size=1600,900 --virtual-time-budget=1500 \
    --screenshot="$TMP/$name.png" "file://$PWD/game/index.html?shot=$scene" 2>/dev/null
  q=82
  while :; do
    sips -s format jpeg -s formatOptions "$q" "$TMP/$name.png" --out "screenshots/$name.jpg" >/dev/null
    size=$(wc -c < "screenshots/$name.jpg")
    [ "$size" -le 250000 ] || [ "$q" -le 40 ] && break
    q=$((q - 8))
  done
  echo "screenshots/$name.jpg  $size bytes (quality $q)"
done
rm -rf "$TMP"
