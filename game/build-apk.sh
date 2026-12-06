#!/bin/bash
# Packages dist/game.html into a signed debug APK (no Gradle; aapt + d8 + apksigner).
set -euo pipefail
cd "$(dirname "$0")"
TOOLS="${DEVICE_TOOLS:-/Users/bytedance/Documents/Codex/2026-11-08/ssh-maochen-10-37-67-186/work/release-data/workspaces/p_Fw4qTxvHh9/.worktree/dh-pAfvV1Ohop/.device-tools}"
export JAVA_HOME="${JAVA_HOME:-$TOOLS/jdk/jdk-17.0.21+9/Contents/Home}"
BT="${ANDROID_BUILD_TOOLS:-$TOOLS/build-tools/android-13}"
JAR="${ANDROID_PLATFORM_JAR:-$TOOLS/platform/android-33-ext5/android.jar}"
export PATH="$JAVA_HOME/bin:/Users/bytedance/.local/node/bin:$PATH"
VERSION=0.9.0
node build.mjs
out=dist/android
rm -rf "$out"; mkdir -p "$out/classes" "$out/dex" "$out/assets" signing
cp dist/game.html "$out/assets/"
javac -source 8 -target 8 -bootclasspath "$JAR" -d "$out/classes" android/src/com/swingtop/game/MainActivity.java 2>&1 | grep -v "bootstrap\|warning" || true
"$BT/d8" --lib "$JAR" --min-api 23 --output "$out/dex" "$out"/classes/com/swingtop/game/*.class
"$BT/aapt" package -f -M android/AndroidManifest.xml -S android/res -I "$JAR" -A "$out/assets" -0 html -F "$out/unsigned.apk"
(cd "$out/dex" && zip -q -u ../unsigned.apk classes.dex)
"$BT/zipalign" -f 4 "$out/unsigned.apk" "$out/aligned.apk"
key=signing/swing-top-debug.jks
[ -f "$key" ] || keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias swingtop -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=Swing Top Local Debug' 2>/dev/null
"$BT/apksigner" sign --ks "$key" --ks-key-alias swingtop --ks-pass pass:android --key-pass pass:android --out "dist/swing-top-$VERSION.apk" "$out/aligned.apk"
"$BT/apksigner" verify --verbose --print-certs "dist/swing-top-$VERSION.apk" | head -8
"$BT/aapt" dump badging "dist/swing-top-$VERSION.apk" | grep -E "^package|launchable|sdkVersion|uses-permission|application-label:"
ls -l "dist/swing-top-$VERSION.apk"
