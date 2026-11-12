#!/usr/bin/env bash
# Turns the website screenshots from the app's screenshot scripts into the landing page's
# images: half size (603 wide from an iPhone's 1206) JPEGs in src/landing/screenshots/.
#
#   (cd ../app && scripts/app-store-screenshots.sh --website)   # or play-store-screenshots.sh
#   scripts/import-screenshots.sh           # from ../app/screenshots/website/ios
#   scripts/import-screenshots.sh android   # from ../app/screenshots/website/android
#
# The full-size PNGs stay in app/screenshots/, which isn't committed.
set -euo pipefail

cd "$(dirname "$0")/.."

SRC=../app/screenshots/website/${1:-ios}
OUT=src/landing/screenshots
WIDTH=${WIDTH:-603}

[[ -d "$SRC" ]] || { echo "no screenshots in $SRC; run the app's screenshot script with --website" >&2; exit 1; }
mkdir -p "$OUT"
for png in "$SRC"/*.png; do
  jpg="$OUT/$(basename "$png" .png).jpg"
  sips -s format jpeg -s formatOptions 82 --resampleWidth "$WIDTH" "$png" --out "$jpg" >/dev/null
  echo "$jpg  $(($(stat -f %z "$jpg") / 1024)) KB"
done
