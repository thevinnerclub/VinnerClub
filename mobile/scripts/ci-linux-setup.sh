#!/usr/bin/env bash
# GitLab CI (Linux): installs Node 22 and the Android SDK command-line tools if they're missing.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
if ! command -v curl > /dev/null || ! command -v unzip > /dev/null || ! command -v xz > /dev/null; then
  apt-get update -qq && apt-get install -y -qq curl unzip xz-utils git > /dev/null
fi

# Node 22 (latest 22.x from nodejs.org)
if [[ ! -x /opt/node/bin/node ]]; then
  F="$(curl -fsSL https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt | awk '/linux-x64.tar.xz$/{print $2}' | head -1)"
  curl -fsSL "https://nodejs.org/dist/latest-v22.x/$F" -o /tmp/node.tar.xz
  mkdir -p /opt/node && tar -xJf /tmp/node.tar.xz -C /opt/node --strip-components=1
fi
/opt/node/bin/node -v

# Android SDK command-line tools (newest listed by Google)
SDK="${ANDROID_HOME:-/opt/android-sdk}"
if [[ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]]; then
  Z="$(curl -fsSL https://dl.google.com/android/repository/repository2-3.xml | grep -o 'commandlinetools-linux-[0-9]*_latest.zip' | sort -V | tail -1)"
  curl -fsSL "https://dl.google.com/android/repository/$Z" -o /tmp/clt.zip
  mkdir -p "$SDK/cmdline-tools" && unzip -q /tmp/clt.zip -d "$SDK/cmdline-tools" && mv "$SDK/cmdline-tools/cmdline-tools" "$SDK/cmdline-tools/latest"
fi
yes | "$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" --licenses > /dev/null || true
"$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" "platform-tools" "platforms;android-36" "build-tools;36.0.0" > /dev/null
echo "✔ Node and Android SDK ready"
