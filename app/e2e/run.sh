#!/usr/bin/env bash
# End-to-end tests of the iOS app in a simulator, against the local API and DynamoDB Local.
# Each test starts from a fresh install and is recorded, so animations can be looked over.
#
#   app/e2e/run.sh                       every test
#   app/e2e/run.sh testCreateAUnit       just these
#   app/e2e/run.sh --watch               show the simulator, and pause after each step
#   app/e2e/run.sh --slow 2              pause this many seconds after each step
#   app/e2e/run.sh --no-build            reuse the last build of the app
#
# Videos, and the API's and tests' logs, go to app/e2e/output/. The app is a Release build:
# its animations run as they do for people, which a development build's don't.
#
# Needs Xcode, Rust, a JRE 17+ and `make local-fetch`. It uses a database of its own, in
# memory, so `make dev-local`'s data isn't touched; but that has to be stopped first, as the
# app and the sign-in page expect the API on :8000 and the web app on :5173.
set -euo pipefail

E2E="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$(dirname "$E2E")"
ROOT="$(dirname "$APP_DIR")"
BUILD="$E2E/.build"
OUT="$E2E/output"
BUNDLE_ID=com.sdunster.tally
SIM_NAME="Tally E2E"
DDB_PORT=8129

build=1 watch=0 pause= tests=()
while (($#)); do
  case "$1" in
    --no-build) build=0 ;;
    --watch) watch=1 ;;
    --slow) pause=${2:?--slow needs a number of seconds}; shift ;;
    -h | --help) sed -n '2,18s/^# \{0,1\}//p' "$0"; exit 0 ;;
    -*) echo "unknown option: $1" >&2; exit 1 ;;
    *) tests+=("$1") ;;
  esac
  shift
done
# Watching is hard to follow at full speed.
[[ -n "$pause" ]] || pause=$watch
if ((${#tests[@]} == 0)); then
  while read -r name; do tests+=("$name"); done < <(sed -nE 's/^ *func (test[A-Za-z0-9]+)\(.*/\1/p' "$E2E"/Tests/*Tests.swift)
fi

say() { echo "==> $*"; }
die() { echo "==> $*" >&2; exit 1; }

for port in 8000 5173 "$DDB_PORT"; do
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null; then
    die "Something is already on port $port. Stop it first (make dev-local uses 8000 and 5173)."
  fi
done

mkdir -p "$BUILD" "$OUT"
rm -rf "${OUT:?}"/*

# ── The app and the tests ─────────────────────────────────────────────────────
APP="$BUILD/app/Build/Products/Release-iphonesimulator/Tally.app"
if ((build)); then
  cd "$APP_DIR"
  [[ -d ios ]] || CI=1 npx expo prebuild --platform ios
  say "Building the app (a few minutes the first time)"
  xcodebuild -workspace ios/Tally.xcworkspace -scheme Tally -configuration Release -sdk iphonesimulator \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath "$BUILD/app" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES \
    COMPILER_INDEX_STORE_ENABLE=NO build >"$OUT/app-build.log" 2>&1 ||
    { tail -30 "$OUT/app-build.log"; die "The app didn't build: $OUT/app-build.log"; }
fi
[[ -d "$APP" ]] || die "No build at $APP; run without --no-build"

sim=$(xcrun simctl list devices available | grep -F "    $SIM_NAME (" | head -1 | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/' || true)
[[ -n "$sim" ]] || sim=$(xcrun simctl create "$SIM_NAME" "${E2E_DEVICE:-iPhone 17}")
xcrun simctl boot "$sim" 2>/dev/null || true
xcrun simctl bootstatus "$sim" >/dev/null
xcrun simctl ui "$sim" appearance light

say "Building the tests"
xcodebuild -project "$E2E/TallyE2E.xcodeproj" -scheme TallyE2E -destination "id=$sim" \
  -derivedDataPath "$BUILD/tests" build-for-testing >"$OUT/tests-build.log" 2>&1 ||
  { grep -E 'error:|FAILED' "$OUT/tests-build.log"; die "The tests didn't build: $OUT/tests-build.log"; }

# ── The API, web app and database ─────────────────────────────────────────────
STATE=$(mktemp -d)
export LOCAL_DDB=java LOCAL_DDB_MEMORY=1 LOCAL_DDB_PORT=$DDB_PORT LOCAL_DDB_STATE="$STATE"
pids=() runner= recorder=
cleanup() {
  [[ -z "$recorder" ]] || kill -INT "$recorder" 2>/dev/null || true
  [[ -z "$runner" ]] || kill "$runner" 2>/dev/null || true
  ((${#pids[@]} == 0)) || kill "${pids[@]}" 2>/dev/null || true
  "$ROOT/local/dynamodb.sh" stop >/dev/null || true
  rm -rf "$STATE"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

say "Starting the local API, web app and database"
"$ROOT/local/dynamodb.sh" start >"$OUT/dynamodb.log"
set -a
# shellcheck source=/dev/null
. "$ROOT/local/local.env"
AWS_ENDPOINT_URL_DYNAMODB="http://localhost:$DDB_PORT"
MOCK_MAIL_DIR="$STATE/mail"
MOCK_STORAGE_DIR="$STATE/storage"
set +a
cd "$ROOT/api"
cargo build --quiet --bin poem-local --bin local-tables --bin cli
target/debug/local-tables >"$OUT/seed.log"
target/debug/cli seed-nsw-ses >>"$OUT/seed.log"
# Anyone with one of these addresses may sign up without an invitation.
target/debug/cli set-instance-signup-domains nsw-ses example.com >>"$OUT/seed.log"
target/debug/cli set-instance-features nsw-ses READINESS >>"$OUT/seed.log"
target/debug/cli import-readiness nsw-ses readiness/hcv-gen-2.json >>"$OUT/seed.log"
RUST_LOG=info target/debug/poem-local --enable-mutations >"$OUT/api.log" 2>&1 &
pids+=($!)
cd "$ROOT/web"
npm run --silent relay >"$OUT/web.log" 2>&1
VITE_TURNSTILE_DISABLED=1 node_modules/.bin/vite --port 5173 --strictPort >>"$OUT/web.log" 2>&1 &
pids+=($!)
for url in http://localhost:8000/ http://localhost:5173/; do
  for _ in $(seq 60); do curl -sf -o /dev/null "$url" && continue 2; sleep 0.5; done
  die "$url didn't come up; see $OUT"
done

# ── The tests ─────────────────────────────────────────────────────────────────
if ((watch)); then
  # Xcode 27 shows simulators in Device Hub; earlier versions have the Simulator app.
  open -a DeviceHub 2>/dev/null || open -a Simulator || true
fi

failed=0
for name in "${tests[@]}"; do
  class=$(basename "$(grep -lE "func $name\(" "$E2E"/Tests/*Tests.swift | head -1)" .swift)
  [[ -n "$class" ]] || die "No test called $name"
  # As someone new: no app data, and no session in the keychain, which outlives the app.
  xcrun simctl terminate "$sim" "$BUNDLE_ID" 2>/dev/null || true
  xcrun simctl uninstall "$sim" "$BUNDLE_ID" 2>/dev/null || true
  xcrun simctl keychain "$sim" reset
  xcrun simctl install "$sim" "$APP"
  xcrun simctl privacy "$sim" grant camera "$BUNDLE_ID"
  xcrun simctl privacy "$sim" grant location "$BUNDLE_ID"
  xcrun simctl location "$sim" set -34.6710,150.8540

  say "$name"
  TEST_RUNNER_E2E_PAUSE=$pause xcodebuild -project "$E2E/TallyE2E.xcodeproj" -scheme TallyE2E \
    -destination "id=$sim" -derivedDataPath "$BUILD/tests" -resultBundlePath "$OUT/$name.xcresult" \
    -only-testing:"TallyE2E/$class/$name" test-without-building >"$OUT/$name.log" 2>&1 &
  runner=$!
  # Record from the first step: xcodebuild takes a while to get there.
  until grep -q 'E2E step' "$OUT/$name.log" 2>/dev/null || ! kill -0 "$runner" 2>/dev/null; do sleep 0.1; done
  xcrun simctl io "$sim" recordVideo --codec=h264 --force "$OUT/$name.mp4" >/dev/null 2>&1 &
  recorder=$!
  if wait "$runner"; then result=passed; else result=FAILED failed=1; fi
  runner=
  kill -INT "$recorder" 2>/dev/null && wait "$recorder" || true
  recorder=
  echo "    $result  $OUT/$name.mp4"
  [[ $result == passed ]] || grep -E 'error:|E2E step' "$OUT/$name.log" | tail -8 | sed 's/^/    /'
done
exit $failed
