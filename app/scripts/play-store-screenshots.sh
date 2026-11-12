#!/usr/bin/env bash
# Captures Google Play phone screenshots from the Android emulator using the mock data
# (EXPO_PUBLIC_MOCK_AUTH=1), at 1080x1920: Play wants 9:16 or 16:9, and the emulator's own
# 20:9 screen is taller than the 2:1 it allows, so the display is resized for the run.
#
#   scripts/play-store-screenshots.sh              # build, run, capture
#   scripts/play-store-screenshots.sh --no-build   # reuse the last debug build
#   scripts/play-store-screenshots.sh --website    # the website's screens
#
# METRO_PORT (default 8081) runs the script's own Metro on another port, so a bundler you
# already have on 8081 can keep running.
#
# Start an emulator first (Android Studio's Device Manager, or `emulator -avd <name>`).
# Android has no launch arguments JS can read, so each screen gets its own Metro with
# EXPO_PUBLIC_SCREENSHOT_ROUTE set (src/mocks/screenshots.ts), which signs in as the mock
# member and opens that route. Output goes to screenshots/play-store/phone/NN-<screen>.png,
# or with --website to screenshots/website/android/<screen>.png (see
# scripts/screenshot-screens.sh).
set -euo pipefail

cd "$(dirname "$0")/.."

export ANDROID_HOME=${ANDROID_HOME:-$HOME/Library/Android/sdk}
export JAVA_HOME=${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}
ADB="$ANDROID_HOME/platform-tools/adb"
PACKAGE=com.sdunster.tally
OUT=screenshots/play-store/phone
SETTLE=${SETTLE:-10}
PORT=${METRO_PORT:-8081}

# name|route, as in app-store-screenshots.sh.
SCREENS=(
  "signin|/(tabs)/(signin)/signin"
  "contacts|/(tabs)/(contacts)/contacts"
  "map|/(tabs)/(map)/map"
  "calendar|/(tabs)/(more)/calendar"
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
  OUT=screenshots/website/android
  SCREENS=("${WEBSITE_SCREENS[@]}")
fi

"$ADB" get-state >/dev/null 2>&1 || { echo "no emulator running; start one first" >&2; exit 1; }
"$ADB" wait-for-device
until [[ $("$ADB" shell getprop sys.boot_completed | tr -d '\r') == 1 ]]; do sleep 2; done

if lsof -ti tcp:"$PORT" >/dev/null; then
  echo "Something is already on port $PORT; stop it first, or set METRO_PORT." >&2
  exit 1
fi

APK=android/app/build/outputs/apk/debug/app-debug.apk
if [[ $build == 1 ]]; then
  CI=1 npx expo prebuild --platform android
  (cd android && ./gradlew app:assembleDebug --quiet)
fi
[[ -f "$APK" ]] || { echo "no debug build at $APK; run without --no-build" >&2; exit 1; }

# Start from nothing, so data cached from earlier mocks can't show, and grant up front what
# the screens would otherwise stop to ask for.
"$ADB" uninstall "$PACKAGE" >/dev/null 2>&1 || true
"$ADB" install -r "$APK" >/dev/null
# ACCESS_LOCAL_NETWORK (Android 17) is what the dev client needs to reach Metro.
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS ACCESS_LOCAL_NETWORK; do
  "$ADB" shell pm grant "$PACKAGE" "android.permission.$p" 2>/dev/null || true
done

# The dev menu's settings, written before the first launch so its welcome sheet and floating
# button never show (the launch URL's parameters only apply from the second launch).
"$ADB" shell run-as "$PACKAGE" sh -c "'mkdir -p shared_prefs && cat > shared_prefs/expo.modules.devmenu.sharedpreferences.xml'" <<'XML'
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <boolean name="isOnboardingFinished" value="true" />
    <boolean name="showsAtLaunch" value="false" />
    <boolean name="showFab" value="false" />
</map>
XML

# A 9:16 screen (a little denser than the phone's own, so as much fits as on its taller
# screen), light mode, the mock unit's town, and a tidy status bar.
"$ADB" shell wm size 1080x1920
"$ADB" shell wm density 380
"$ADB" shell cmd uimode night no >/dev/null
"$ADB" emu geo fix 150.8544 -34.6720 >/dev/null
"$ADB" shell settings put global sysui_demo_allowed 1
"$ADB" shell settings put global sysui_tuner_demo_on 1
demo() { "$ADB" shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null; }
demo enter
demo clock -e hhmm 0941
demo battery -e level 100 -e plugged false
demo network -e wifi show -e level 4 -e fully true
demo network -e mobile hide
demo notifications -e visible false

METRO_PID=
stop_metro() {
  [[ -n "$METRO_PID" ]] && kill "$METRO_PID" 2>/dev/null && wait "$METRO_PID" 2>/dev/null
  METRO_PID=
  return 0
}
trap 'stop_metro; demo exit; "$ADB" shell wm size reset; "$ADB" shell wm density reset' EXIT
"$ADB" reverse tcp:"$PORT" tcp:"$PORT" >/dev/null

# Each screen needs its own Metro, since the route is baked into the bundle. --clear makes
# sure the new value is used.
start_metro() {
  EXPO_PUBLIC_MOCK_AUTH=1 EXPO_PUBLIC_SCREENSHOT_ROUTE=$1 CI=1 \
    npx expo start --dev-client --port "$PORT" --clear >/tmp/tally-play-screenshots-metro.log 2>&1 &
  METRO_PID=$!
  until curl -sf "http://localhost:$PORT/status" >/dev/null; do sleep 1; done
  # Build the bundle up front so the screenshot doesn't catch the splash screen.
  local url
  url=$(curl -sf -H "expo-platform: android" -H "accept: application/expo+json,application/json" \
    "http://localhost:$PORT" | sed -E 's/.*"launchAsset":\{[^}]*"url":"([^"]+)".*/\1/')
  curl -sf "$url" -o /dev/null
}

# The __expo_ parameters keep the dev menu and its floating button out of the way.
launch() {
  "$ADB" shell am force-stop "$PACKAGE"
  "$ADB" shell am start -a android.intent.action.VIEW -d \
    "tally://expo-development-client/?url=http%3A%2F%2Flocalhost%3A$PORT%3F__expo_disable_fab%3D1%26__expo_disable_onboarding%3D1" \
    "$PACKAGE" >/dev/null
}

# Takes a screenshot once two captures a few seconds apart match, as on iOS.
capture() {
  local file=$1 prev="$1.prev.png" tries=0
  rm -f "$prev"
  while true; do
    "$ADB" exec-out screencap -p >"$file"
    if [[ -f "$prev" ]] && cmp -s "$file" "$prev" && (($(stat -f %z "$file") > 150000)); then break; fi
    if ((tries++ >= 30)); then echo "  (still changing after 90s: $file)" >&2; break; fi
    mv "$file" "$prev"
    sleep 3
  done
  rm -f "$prev"
}

mkdir -p "$OUT"
i=1
for entry in "${SCREENS[@]}"; do
  name=${entry%%|*}
  route=${entry#*|}
  start_metro "$route"
  launch
  # The first launch after installing downloads the mock contacts; give it longer.
  ((i == 1)) && sleep 20
  sleep "$SETTLE"
  if [[ $website == 1 ]]; then
    file="$OUT/$name.png"
  else
    file=$(printf '%s/%02d-%s.png' "$OUT" "$i" "$name")
  fi
  capture "$file"
  echo "$file  $(sips -g pixelWidth -g pixelHeight "$file" | awk '/pixel/ {printf "%s ", $2}')"
  stop_metro
  i=$((i + 1))
done

echo "Done: $OUT"
