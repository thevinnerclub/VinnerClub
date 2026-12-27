#!/usr/bin/env bash
# Makes the Android signing key ONCE, and prints what to paste into the build service's secrets.
# Keep hybrix-release.keystore and the password safe: every update of the app must be signed with it.
# Needs Java (keytool), e.g. from Android Studio or `brew install openjdk`.
set -euo pipefail
cd "$(dirname "$0")/.."
FILE=hybrix-release.keystore
ALIAS=hybrix
if [[ -f "$FILE" ]]; then echo "$FILE already exists. Not overwriting it."; exit 1; fi
read -rsp "Choose a keystore password (6+ characters): " PW; echo
keytool -genkeypair -v -keystore "$FILE" -alias "$ALIAS" -keyalg RSA -keysize 4096 -validity 10000 \
  -storepass "$PW" -keypass "$PW" -dname "CN=Vinner, O=Vinner, C=IN"
echo
echo "Add these secrets to the build service (GitHub: Settings → Secrets and variables → Actions; GitLab: Settings → CI/CD → Variables, masked):"
echo "  ANDROID_KEYSTORE_BASE64   = (contents of hybrix-release.keystore.b64, created next to this file)"
echo "  ANDROID_KEYSTORE_PASSWORD = the password you just typed"
echo "  ANDROID_KEY_ALIAS         = $ALIAS"
base64 < "$FILE" | tr -d '\n' > "$FILE.b64"
echo
echo "Then delete $FILE.b64, and back up $FILE somewhere safe (not in the code repository)."
