#!/usr/bin/env bash
# Builds the Android app into mobile/out/. Run scripts/prepare.mjs android first.
#
# Signing (set all of these to make a release build that installs over the last one and goes on Google Play):
#   ANDROID_KEYSTORE_BASE64   the keystore file as base64 (make one with scripts/make-keystore.sh)
#   ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD (defaults to the keystore password)
# Without them you get a debug-signed APK: fine for testing, but each new build has to be installed fresh.
#
# VINNER_APP_PLATFORMS: android-apk and/or android-aab (comma separated). Default android-apk.
set -euo pipefail
cd "$(dirname "$0")/.."
V="${VINNER_APP_VERSION:-1.0.0}"
B="${VINNER_APP_BUILD:-1}"
P="${VINNER_APP_PLATFORMS:-android-apk}"
OUT="$PWD/out"
mkdir -p "$OUT"
want_apk=0; want_aab=0
[[ "$P" == *android-apk* ]] && want_apk=1
[[ "$P" == *android-aab* ]] && want_aab=1
[[ $want_apk == 0 && $want_aab == 0 ]] && want_apk=1

cd android
chmod +x gradlew
if [[ -n "${ANDROID_KEYSTORE_BASE64:-}" ]]; then
  echo "$ANDROID_KEYSTORE_BASE64" | base64 --decode > "$OUT/../release.keystore"
  KS="$(cd "$OUT/.." && pwd)/release.keystore"
  SIGN=(
    "-Pandroid.injected.signing.store.file=$KS"
    "-Pandroid.injected.signing.store.password=${ANDROID_KEYSTORE_PASSWORD:?ANDROID_KEYSTORE_PASSWORD is missing}"
    "-Pandroid.injected.signing.key.alias=${ANDROID_KEY_ALIAS:?ANDROID_KEY_ALIAS is missing}"
    "-Pandroid.injected.signing.key.password=${ANDROID_KEY_PASSWORD:-$ANDROID_KEYSTORE_PASSWORD}"
  )
  TASKS=()
  [[ $want_apk == 1 ]] && TASKS+=(assembleRelease)
  [[ $want_aab == 1 ]] && TASKS+=(bundleRelease)
  ./gradlew --no-daemon "${SIGN[@]}" "${TASKS[@]}"
  [[ $want_apk == 1 ]] && cp app/build/outputs/apk/release/app-release.apk "$OUT/vinner-$V-$B.apk"
  [[ $want_aab == 1 ]] && cp app/build/outputs/bundle/release/app-release.aab "$OUT/vinner-$V-$B.aab"
  MODE=signed
  rm -f "$KS"
else
  echo "⚠ No keystore: making a debug-signed build (for testing only)."
  TASKS=()
  [[ $want_apk == 1 ]] && TASKS+=(assembleDebug)
  [[ $want_aab == 1 ]] && TASKS+=(bundleRelease)
  ./gradlew --no-daemon "${TASKS[@]}"
  [[ $want_apk == 1 ]] && cp app/build/outputs/apk/debug/app-debug.apk "$OUT/vinner-$V-$B-debug.apk"
  # An unsigned bundle can't go on Google Play; it's kept only so the build doesn't fail
  [[ $want_aab == 1 ]] && cp app/build/outputs/bundle/release/app-release.aab "$OUT/vinner-$V-$B-unsigned.aab"
  MODE=debug
fi
ls -la "$OUT"
# Tell GitHub Actions how it was signed (used in the download name)
[[ -n "${GITHUB_ENV:-}" ]] && echo "VINNER_SIGNING=$MODE" >> "$GITHUB_ENV"
echo "✔ Android build done ($MODE)"
