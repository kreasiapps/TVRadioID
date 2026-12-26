#!/usr/bin/env bash
# Bangun APK RadioTV Indonesia tanpa Gradle (memakai Android SDK yang sudah terpasang).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SITE="$(dirname "$HERE")"

# Pakai JDK lokal bila java belum ada di PATH.
if ! command -v java >/dev/null 2>&1; then
  LOCAL_JDK="$HOME/Android/jdk-17"
  if [ -x "$LOCAL_JDK/bin/java" ]; then
    export JAVA_HOME="$LOCAL_JDK"
    export PATH="$JAVA_HOME/bin:$PATH"
  fi
fi

SDK="${ANDROID_HOME:-$HOME/Android/Sdk}"
BT="$SDK/build-tools/35.0.0"
ANDROID_JAR="$SDK/platforms/android-35/android.jar"
KEYSTORE="$HERE/tvradio.keystore"
KEYPASS="tvradio"
OUT="$HERE/TVRadioID-2.0.apk"

for f in "$BT/aapt2" "$BT/d8" "$BT/apksigner" "$BT/zipalign" "$ANDROID_JAR"; do
  if [ ! -f "$f" ]; then
    echo "Tidak ditemukan: $f" >&2
    echo "Pasang Android SDK platform 35 dan build-tools 35.0.0." >&2
    exit 1
  fi
done

echo "==> Menyalin aset situs ke assets/www"
rm -rf "$HERE/assets/www"
mkdir -p "$HERE/assets/www"
for f in index.html radio.html tv.html remote.html style.css compact.css script.js qrcode.js stations-data.js stations.json hls.min.js QRIS.png extras.js channel-source.js download.html downloads.js downloads-ui.js; do
  cp "$SITE/$f" "$HERE/assets/www/$f"
done

echo "==> Bersihkan folder build"
rm -rf "$HERE/build"
mkdir -p "$HERE/build/res" "$HERE/build/classes" "$HERE/build/dex" "$HERE/build/apk"

echo "==> Kompilasi resource"
"$BT/aapt2" compile --dir "$HERE/res" -o "$HERE/build/res.zip"
"$BT/aapt2" link \
  -o "$HERE/build/apk/app-unsigned.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$HERE/AndroidManifest.xml" \
  -A "$HERE/assets" \
  --min-sdk-version 21 \
  --target-sdk-version 35 \
  --version-code 13 \
  --version-name 2.1 \
  "$HERE/build/res.zip"

echo "==> Kompilasi Java"
javac -source 8 -target 8 -bootclasspath "$ANDROID_JAR" \
  -d "$HERE/build/classes" \
  "$HERE/src/com/apahudi/tvradio/MainActivity.java" 2> "$HERE/build/javac.log"
grep -v -e "bootstrap classpath" -e "obsolete" -e "Xlint" -e "^Note:" -e "warning" \
  "$HERE/build/javac.log" || true

echo "==> Dex"
"$BT/d8" --lib "$ANDROID_JAR" --min-api 21 \
  --output "$HERE/build/dex" \
  "$HERE"/build/classes/com/apahudi/tvradio/*.class
(cd "$HERE/build/dex" && zip -q -j ../apk/app-unsigned.apk classes.dex)

echo "==> Zipalign"
"$BT/zipalign" -f 4 \
  "$HERE/build/apk/app-unsigned.apk" \
  "$HERE/build/apk/app-aligned.apk"

echo "==> Tanda tangani APK"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair \
    -keystore "$KEYSTORE" -alias tvradio \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$KEYPASS" -keypass "$KEYPASS" \
    -dname "CN=RadioTV Indonesia, OU=ApahUdi, O=RadioTV, L=Indonesia, C=ID" \
    >/dev/null 2>&1
fi
"$BT/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass "pass:$KEYPASS" \
  --key-pass "pass:$KEYPASS" \
  --out "$OUT" \
  "$HERE/build/apk/app-aligned.apk"

echo "==> Verifikasi"
"$BT/apksigner" verify --print-certs "$OUT"
ls -lh "$OUT"
echo "Selesai: $OUT"
