#!/bin/bash
# Builds Aimyard.apk without Gradle: aapt2 -> javac -> d8 -> zipalign -> apksigner.
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:-/opt/android-sdk}
BT=$SDK/build-tools/35.0.0
JAR=$SDK/platforms/android-35/android.jar
OUT=build
rm -rf $OUT && mkdir -p $OUT/res $OUT/gen $OUT/classes $OUT/assets/web
cp ../web/*.html ../web/*.css ../web/*.js $OUT/assets/web/
mkdir -p $OUT/assets/web/rooftops/art
cp ../web/rooftops/*.js $OUT/assets/web/rooftops/
cp ../web/rooftops/art/*.js $OUT/assets/web/rooftops/art/

# APP_ID / APP_LABEL build a second app that installs next to the normal one, e.g.
#   APP_ID=com.aimyard.game3 APP_LABEL="Aimyard 3" ./build.sh
APP_LABEL=${APP_LABEL:-Aimyard}
sed "s/android:label=\"Aimyard\"/android:label=\"$APP_LABEL\"/" AndroidManifest.xml > $OUT/AndroidManifest.xml

$BT/aapt2 compile --dir res -o $OUT/res/res.zip
$BT/aapt2 link -o $OUT/base.apk -I $JAR --manifest $OUT/AndroidManifest.xml ${APP_ID:+--rename-manifest-package $APP_ID} \
  --java $OUT/gen -A $OUT/assets --min-sdk-version 24 --target-sdk-version 35 \
  $OUT/res/res.zip
javac -source 8 -target 8 -nowarn -Xlint:-options -bootclasspath $JAR -d $OUT/classes \
  $(find src $OUT/gen -name '*.java')
$BT/d8 --release --min-api 24 --lib $JAR --output $OUT $(find $OUT/classes -name '*.class')
(cd $OUT && zip -q -j base.apk classes.dex)
$BT/zipalign -f -p 4 $OUT/base.apk $OUT/aligned.apk
KS=${KEYSTORE:-$HOME/.aimyard-release.jks}
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -storepass aimyard -keypass aimyard -alias aimyard \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Aimyard" >/dev/null 2>&1
fi
$BT/apksigner sign --ks "$KS" --ks-pass pass:aimyard --key-pass pass:aimyard --out Aimyard.apk $OUT/aligned.apk
$BT/apksigner verify Aimyard.apk && ls -la Aimyard.apk
