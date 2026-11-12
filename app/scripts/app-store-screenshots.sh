#!/usr/bin/env bash
# Captures App Store screenshots from the iOS simulators using the mock data
# (EXPO_PUBLIC_MOCK_AUTH=1), at the sizes App Store Connect requires:
#   iPhone 6.9"       1320x2868  (iPhone 18 Pro Max)
#   iPhone 6.1"/6.3"  1206x2622  (iPhone 18 Pro)
#   iPad 13"          2064x2752  (iPad Pro 13-inch, needed because supportsTablet is on)
#
#   scripts/app-store-screenshots.sh              # build, run, capture
#   scripts/app-store-screenshots.sh --no-build   # reuse the last simulator build
#   scripts/app-store-screenshots.sh --website    # the website's screens, iPhone 6.3" only
#
# METRO_PORT (default 8081) runs the script's own Metro on another port, so a bundler you
# already have on 8081 can keep running.
#
# Each screen is a fresh launch with `-screenshotRoute <route>`, which signs in as the mock
# member and opens that route (src/mocks/screenshots.ts), so nothing needs tapping.
# Output goes to screenshots/app-store/<device>/NN-<screen>.png, or with --website to
# screenshots/website/ios/<screen>.png (see scripts/screenshot-screens.sh), which
# web/scripts/import-screenshots.sh turns into the website's images.
set -euo pipefail

cd "$(dirname "$0")/.."

# output folder|simulator
TARGETS=(
  "iphone-6.9|iPhone 18 Pro Max"
  "iphone-6.3|iPhone 18 Pro"
  "ipad-13|iPad Pro 13-inch (M5)"
)
BUNDLE_ID=com.sdunster.tally
OUT=screenshots/app-store
SETTLE=${SETTLE:-10}
PORT=${METRO_PORT:-8081}

# name|route. Apps that aren't in the default tab bar open on top of More.
SCREENS=(
  "signin|/(tabs)/(signin)/signin"
  "contacts|/(tabs)/(contacts)/contacts"
  "map|/(tabs)/(map)/map"
  "calendar|/(tabs)/(more)/calendar"
  "equipment|/(tabs)/(equipment)/equipment"
  "more|/(tabs)/(more)/more"
)

build=1
website=0
for arg in "$@"; do
  case "$arg" in
    --no-build) build=0 ;;
    --website) website=1 ;;
    *) echo "unknown option: $arg" >&2; exit 1 ;;
  esac
done

if [[ $website == 1 ]]; then
  source scripts/screenshot-screens.sh
  TARGETS=("ios|iPhone 18 Pro")
  OUT=screenshots/website
  SCREENS=("${WEBSITE_SCREENS[@]}")
fi

udid() {
  xcrun simctl list devices available | grep -F "    $1 (" | head -1 | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/'
}

DEVICES=()
DIRS=()
for target in "${TARGETS[@]}"; do
  sim=${target#*|}
  d=$(udid "$sim")
  [[ -n "$d" ]] || { echo "simulator not found: $sim" >&2; exit 1; }
  DEVICES+=("$d")
  DIRS+=("$OUT/${target%%|*}")
done

# A fresh boot clears any alerts left on screen.
for d in "${DEVICES[@]}"; do
  xcrun simctl shutdown "$d" 2>/dev/null || true
  xcrun simctl boot "$d"
  xcrun simctl bootstatus "$d" >/dev/null
  xcrun simctl ui "$d" appearance light
  xcrun simctl status_bar "$d" override --time 9:41 --dataNetwork wifi --wifiMode active --wifiBars 3 \
    --cellularMode active --cellularBars 4 --batteryState charged --batteryLevel 100
done

export EXPO_PUBLIC_MOCK_AUTH=1
APP=ios/build/Build/Products/Debug-iphonesimulator/Tally.app
if [[ $build == 1 ]]; then
  CI=1 npx expo prebuild --platform ios
  xcodebuild -workspace ios/Tally.xcworkspace -scheme Tally -configuration Debug -sdk iphonesimulator \
    -destination "id=${DEVICES[0]}" -derivedDataPath ios/build -quiet build
fi
[[ -d "$APP" ]] || { echo "no simulator build at $APP; run without --no-build" >&2; exit 1; }

# Metro serves the JS with mock mode on, so it can't reuse a bundler that's already running.
if lsof -ti tcp:"$PORT" >/dev/null; then
  echo "Something is already on port $PORT; stop it first, or set METRO_PORT." >&2
  exit 1
fi
CI=1 npx expo start --dev-client --port "$PORT" >/tmp/tally-screenshots-metro.log 2>&1 &
METRO_PID=$!
trap 'kill $METRO_PID 2>/dev/null; for d in "${DEVICES[@]}"; do xcrun simctl status_bar "$d" clear; done' EXIT
until curl -sf "http://localhost:$PORT/status" >/dev/null; do sleep 1; done

# Takes a screenshot once the screen has finished drawing: two captures a few seconds apart
# match, and it's bigger than the splash screen (a logo on white, about 100 KB). Gives up
# after 90 seconds and keeps what it has.
capture() {
  local d=$1 file=$2 prev="$2.prev.png" tries=0
  rm -f "$prev"
  while true; do
    xcrun simctl io "$d" screenshot --type=png "$file" >/dev/null 2>&1
    if [[ -f "$prev" ]] && cmp -s "$file" "$prev" && (($(stat -f %z "$file") > 150000)); then break; fi
    if ((tries++ >= 30)); then echo "  (still changing after 90s: $file)" >&2; break; fi
    mv "$file" "$prev"
    sleep 3
  done
  rm -f "$prev"
}

# Skips the dev launcher and keeps the dev menu out of the way.
LAUNCH_ARGS=(--initialUrl "http://localhost:$PORT" -EXDevMenuIsOnboardingFinished YES
  -EXDevMenuShowsAtLaunch NO -EXDevMenuShowFloatingActionButton NO)

# Start from nothing, so data cached from earlier mocks (contacts, chosen units) can't show.
for d in "${DEVICES[@]}"; do
  xcrun simctl uninstall "$d" "$BUNDLE_ID" 2>/dev/null || true
  xcrun simctl keychain "$d" reset
  xcrun simctl install "$d" "$APP"
done

# Build the bundle up front so the screenshots don't catch the splash screen while Metro works.
BUNDLE_URL=$(curl -sf -H "expo-platform: ios" -H "accept: application/expo+json,application/json" \
  "http://localhost:$PORT" | sed -E 's/.*"launchAsset":\{[^}]*"url":"([^"]+)".*/\1/')
curl -sf "$BUNDLE_URL" -o /dev/null

# The first launch after installing is slower still (it downloads the mock contacts), so make
# one that isn't kept.
for n in "${!DEVICES[@]}"; do
  xcrun simctl launch "${DEVICES[$n]}" "$BUNDLE_ID" "${LAUNCH_ARGS[@]}" -screenshotRoute /more >/dev/null
done
for n in "${!DEVICES[@]}"; do
  mkdir -p "${DIRS[$n]}"
  capture "${DEVICES[$n]}" "${DIRS[$n]}/warm-up.png"
  rm -f "${DIRS[$n]}/warm-up.png"
done

for n in "${!DEVICES[@]}"; do
  d=${DEVICES[$n]}
  dir=${DIRS[$n]}
  mkdir -p "$dir"
  i=1
  for entry in "${SCREENS[@]}"; do
    name=${entry%%|*}
    route=${entry#*|}
    xcrun simctl terminate "$d" "$BUNDLE_ID" 2>/dev/null || true
    xcrun simctl launch "$d" "$BUNDLE_ID" "${LAUNCH_ARGS[@]}" -screenshotRoute "$route" >/dev/null
    sleep "$SETTLE"
    if [[ $website == 1 ]]; then
      file="$dir/$name.png"
    else
      file=$(printf '%s/%02d-%s.png' "$dir" "$i" "$name")
    fi
    capture "$d" "$file"
    echo "$file  $(sips -g pixelWidth -g pixelHeight "$file" | awk '/pixel/ {printf "%s ", $2}')"
    i=$((i + 1))
  done
done

echo "Done: $OUT"
