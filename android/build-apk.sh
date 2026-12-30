#!/bin/bash
# Build signed debug APK without Gradle/Capacitor: aapt2 + javac + d8 + zipalign + apksigner.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; SDK="${ANDROID_SDK:-$HOME/workspace/.android-build/sdk}"
BT="$SDK/build-tools/34.0.0"; AJAR="$SDK/platforms/android-34/android.jar"
OUT="$ROOT/android/build"; rm -rf "$OUT"; mkdir -p "$OUT/assets/dist" "$OUT/classes"
cp "$ROOT/index.html" "$ROOT/styles.css" "$ROOT/icon.svg" "$OUT/assets/"
cp "$ROOT/dist/bundle.js" "$OUT/assets/dist/"
"$BT/aapt2" compile --dir "$ROOT/android/res" -o "$OUT/res.zip" 2>/dev/null || true
"$BT/aapt2" link -o "$OUT/base.apk" -I "$AJAR" --manifest "$ROOT/android/AndroidManifest.xml" -A "$OUT/assets" --min-sdk-version 24 --target-sdk-version 34 $([ -f "$OUT/res.zip" ] && echo "$OUT/res.zip") --java "$OUT/gen" 2>/dev/null || \
"$BT/aapt2" link -o "$OUT/base.apk" -I "$AJAR" --manifest "$ROOT/android/AndroidManifest.xml" -A "$OUT/assets" --min-sdk-version 24 --target-sdk-version 34
javac -source 17 -target 17 -cp "$AJAR" -d "$OUT/classes" $(find "$ROOT/android/src" -name '*.java')
"$BT/d8" --lib "$AJAR" --min-api 24 --output "$OUT" $(find "$OUT/classes" -name '*.class')
cd "$OUT" && zip -q base.apk classes.dex && "$BT/zipalign" -f 4 base.apk aligned.apk
KS="$ROOT/android/debug.keystore"
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias televault -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=TeleVault,O=Veltrix Solutions,C=QA" >/dev/null 2>&1
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android --out "$ROOT/TeleVault.apk" aligned.apk
"$BT/apksigner" verify --verbose "$ROOT/TeleVault.apk" | head -3
ls -lh "$ROOT/TeleVault.apk"
