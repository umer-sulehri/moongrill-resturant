#!/bin/bash
# Makes mobile/release/Moon-Grill.apk. Needs Android Studio with one SDK installed.
# Run it as: SERVER=192.168.1.104:5173 MOON_GRILL_KEYS=/folder/of/the/key mobile/build.sh
# SERVER is the address the app opens the first time. Raise versionCode in AndroidManifest.xml for every new version.
# The signing key lives OUTSIDE the project and must be kept: phones only accept an update signed with the same key.
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
export PATH="$JAVA_HOME/bin:$PATH"
KEYS="${MOON_GRILL_KEYS:?Set MOON_GRILL_KEYS to the folder that holds the signing key}"
SERVER="${SERVER:?Set SERVER to the Moon Grill address, for example 192.168.1.104:5173}"
[[ "$SERVER" =~ ^(https?://)?[A-Za-z0-9.:-]+$ ]] || { echo "SERVER is not a plain address"; exit 1; }
TOOLS="$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)"
JAR="$(ls -d "$SDK"/platforms/*/android.jar | sort -V | tail -1)"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT

if [ ! -f "$KEYS/moon-grill-android.jks" ]; then
  mkdir -p "$KEYS" && chmod 700 "$KEYS"
  (umask 077; openssl rand -hex 24 > "$KEYS/moon-grill-android.password")
  keytool -genkeypair -keystore "$KEYS/moon-grill-android.jks" -alias moon-grill -keyalg RSA -keysize 3072 -validity 12000 \
    -dname "CN=Moon Grill" -storepass:file "$KEYS/moon-grill-android.password" 2>/dev/null
  chmod 600 "$KEYS/moon-grill-android.jks"
fi

cp -R assets "$OUT/assets"
echo "const MOON_GRILL_ADDRESS = \"$SERVER\";" > "$OUT/assets/server.js"
"$TOOLS/aapt2" compile --dir res -o "$OUT/res.zip"
"$TOOLS/aapt2" link -I "$JAR" --manifest AndroidManifest.xml -A "$OUT/assets" -o "$OUT/app.zip" "$OUT/res.zip"
mkdir "$OUT/classes"
javac --release 11 -classpath "$JAR" -d "$OUT/classes" src/pk/moongrill/app/*.java
"$TOOLS/d8" --release --min-api 24 --lib "$JAR" --output "$OUT" "$OUT"/classes/pk/moongrill/app/*.class
(cd "$OUT" && zip -q app.zip classes.dex)
"$TOOLS/zipalign" -f -p 4 "$OUT/app.zip" "$OUT/aligned.apk"
mkdir -p release
"$TOOLS/apksigner" sign --ks "$KEYS/moon-grill-android.jks" --ks-pass "file:$KEYS/moon-grill-android.password" --out "$OUT/Moon-Grill.apk" "$OUT/aligned.apk"
"$TOOLS/apksigner" verify "$OUT/Moon-Grill.apk"
mv "$OUT/Moon-Grill.apk" release/Moon-Grill.apk
ls -lh release/Moon-Grill.apk
