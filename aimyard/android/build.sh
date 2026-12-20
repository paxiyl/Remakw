#!/bin/bash
# Builds Aimyard.apk without Gradle: aapt2 -> javac -> d8 -> zipalign -> apksigner.
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:-/opt/android-sdk}
BT=$SDK/build-tools/35.0.0
JAR=$SDK/platforms/android-35/android.jar
OUT=build
rm -rf $OUT && mkdir -p $OUT/res $OUT/gen $OUT/classes $OUT/assets/web
cp ../../docs/*.html ../../docs/*.css ../../docs/*.js $OUT/assets/web/
mkdir -p $OUT/assets/web/rooftops/art
cp ../../docs/rooftops/*.js $OUT/assets/web/rooftops/
cp ../../docs/rooftops/art/*.js $OUT/assets/web/rooftops/art/

$BT/aapt2 compile --dir res -o $OUT/res/res.zip
$BT/aapt2 link -o $OUT/base.apk -I $JAR --manifest AndroidManifest.xml \
  --java $OUT/gen -A $OUT/assets --min-sdk-version 24 --target-sdk-version 35 \
  $OUT/res/res.zip
javac -source 8 -target 8 -nowarn -Xlint:-options -bootclasspath $JAR -d $OUT/classes \
  $(find src $OUT/gen -name '*.java')
$BT/d8 --release --min-api 24 --lib $JAR --output $OUT $(find $OUT/classes -name '*.class')
(cd $OUT && zip -q -j base.apk classes.dex)
$BT/zipalign -f -p 4 $OUT/base.apk $OUT/aligned.apk
KS=${KEYSTORE:-$HOME/.aimyard-release.jks}
# signing password: set KS_PASS in the environment (never commit it)
KP=${KS_PASS:?set KS_PASS to the keystore password}
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -storepass "$KP" -keypass "$KP" -alias aimyard \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Aimyard" >/dev/null 2>&1
fi
$BT/apksigner sign --ks "$KS" --ks-pass env:KS_PASS --key-pass env:KS_PASS --out Aimyard.apk $OUT/aligned.apk
$BT/apksigner verify Aimyard.apk && ls -la Aimyard.apk
