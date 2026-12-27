#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v xcodegen >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    brew install xcodegen
  else
    echo "xcodegen is required: https://github.com/yonaskolb/XcodeGen" >&2
    exit 1
  fi
fi

xcodegen generate

xcodebuild \
  -project Smena.xcodeproj \
  -scheme Smena \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY="" \
  build

rm -rf Payload Smena-unsigned.ipa
mkdir -p Payload
cp -R build/Build/Products/Release-iphoneos/Smena.app Payload/
zip -qry Smena-unsigned.ipa Payload

echo "Built $(pwd)/Smena-unsigned.ipa"
ls -lh Smena-unsigned.ipa
