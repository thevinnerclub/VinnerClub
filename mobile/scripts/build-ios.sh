#!/usr/bin/env bash
# Builds the iPhone app into mobile/out/ (needs a Mac with Xcode 26 or newer). Run scripts/prepare.mjs ios first.
#
# Signed .ipa (for TestFlight, the App Store or registered test phones) needs an Apple Developer account and:
#   IOS_CERT_P12_BASE64   your "Apple Distribution" certificate (.p12) as base64
#   IOS_CERT_PASSWORD     its password
#   IOS_PROFILE_BASE64    the provisioning profile (.mobileprovision) for the app id, as base64
#   IOS_TEAM_ID           your 10-character team id
#   IOS_EXPORT_METHOD     app-store-connect (default, for TestFlight / App Store) or release-testing (ad hoc)
# Without them you get a Simulator build (.zip): it runs in Xcode's iPhone Simulator, not on a real iPhone.
set -euo pipefail
cd "$(dirname "$0")/.."
V="${HYBRIX_APP_VERSION:-1.0.0}"
B="${HYBRIX_APP_BUILD:-1}"
OUT="$PWD/out"
mkdir -p "$OUT"

# Use the newest Xcode 26+ if several are installed (CI runners)
XC="$(ls -d /Applications/Xcode_26*.app /Applications/Xcode-26*.app 2>/dev/null | sort -V | tail -1 || true)"
if [[ -n "$XC" ]]; then sudo xcode-select -s "$XC" || true; fi
xcodebuild -version

if [[ -d ios/App/App.xcworkspace ]]; then SRC=(-workspace ios/App/App.xcworkspace); else SRC=(-project ios/App/App.xcodeproj); fi

if [[ -n "${IOS_CERT_P12_BASE64:-}" && -n "${IOS_PROFILE_BASE64:-}" && -n "${IOS_TEAM_ID:-}" ]]; then
  TMP="${RUNNER_TEMP:-$(mktemp -d)}"
  KC="$TMP/hybrix-build.keychain-db"
  KCP="$(uuidgen)"
  security create-keychain -p "$KCP" "$KC"
  security set-keychain-settings -lut 3600 "$KC"
  security unlock-keychain -p "$KCP" "$KC"
  echo "$IOS_CERT_P12_BASE64" | base64 --decode > "$TMP/cert.p12"
  security import "$TMP/cert.p12" -k "$KC" -P "${IOS_CERT_PASSWORD:-}" -T /usr/bin/codesign -T /usr/bin/security
  security set-key-partition-list -S apple-tool:,apple: -s -k "$KCP" "$KC" > /dev/null
  security list-keychains -d user -s "$KC" $(security list-keychains -d user | tr -d '"')
  echo "$IOS_PROFILE_BASE64" | base64 --decode > "$TMP/app.mobileprovision"
  security cms -D -i "$TMP/app.mobileprovision" > "$TMP/profile.plist"
  UUID="$(/usr/libexec/PlistBuddy -c 'Print :UUID' "$TMP/profile.plist")"
  PNAME="$(/usr/libexec/PlistBuddy -c 'Print :Name' "$TMP/profile.plist")"
  for d in "$HOME/Library/MobileDevice/Provisioning Profiles" "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"; do
    mkdir -p "$d"; cp "$TMP/app.mobileprovision" "$d/$UUID.mobileprovision"
  done
  # Manual signing on the App target only (Swift packages must not get a profile)
  node scripts/ios-signing.mjs "$IOS_TEAM_ID" "$PNAME"
  METHOD="${IOS_EXPORT_METHOD:-app-store-connect}"
  APPID="$(node -e "console.log(JSON.parse(require('fs').readFileSync('capacitor.config.json','utf8')).appId)")"
  xcodebuild "${SRC[@]}" -scheme App -configuration Release -destination 'generic/platform=iOS' \
    -archivePath "$OUT/App.xcarchive" archive \
    MARKETING_VERSION="$V" CURRENT_PROJECT_VERSION="$B" OTHER_CODE_SIGN_FLAGS="--keychain $KC"
  cat > "$OUT/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>$METHOD</string>
  <key>teamID</key><string>$IOS_TEAM_ID</string>
  <key>signingStyle</key><string>manual</string>
  <key>signingCertificate</key><string>Apple Distribution</string>
  <key>provisioningProfiles</key><dict><key>$APPID</key><string>$PNAME</string></dict>
  <key>uploadSymbols</key><true/>
</dict></plist>
PLIST
  xcodebuild -exportArchive -archivePath "$OUT/App.xcarchive" -exportPath "$OUT/ipa" -exportOptionsPlist "$OUT/ExportOptions.plist"
  mv "$OUT"/ipa/*.ipa "$OUT/hybrix-$V-$B.ipa"
  rm -rf "$OUT/ipa" "$OUT/App.xcarchive" "$TMP/cert.p12"
  security delete-keychain "$KC" || true
  MODE=signed
else
  echo "⚠ No Apple signing details: making a Simulator build (runs in Xcode's Simulator only)."
  xcodebuild "${SRC[@]}" -scheme App -configuration Release -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath "$OUT/dd" CODE_SIGNING_ALLOWED=NO MARKETING_VERSION="$V" CURRENT_PROJECT_VERSION="$B" build
  APP="$(find "$OUT/dd" -type d -name 'App.app' -path '*iphonesimulator*' | head -1)"
  (cd "$(dirname "$APP")" && zip -qry "$OUT/hybrix-$V-$B-simulator.zip" App.app)
  rm -rf "$OUT/dd"
  MODE=simulator
fi
ls -la "$OUT"
[[ -n "${GITHUB_ENV:-}" ]] && echo "HYBRIX_SIGNING=$MODE" >> "$GITHUB_ENV"
echo "✔ iPhone build done ($MODE)"
