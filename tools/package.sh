#!/usr/bin/env bash
# Builds build/Slinky-Remake.jar: Java 8 classes + resources + the FML core-plugin manifest + the SRG mappings.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; B="$ROOT/build"
"$ROOT/tools/compile.sh"
STAGE="$B/jar"; rm -rf "$STAGE"; mkdir -p "$STAGE"
cp -r "$B/classes/." "$STAGE/"
cp -r "$ROOT/src/main/resources/." "$STAGE/"
cp -r "$ROOT/packaging/dev" "$STAGE/"
mkdir -p "$STAGE/META-INF/licenses"
cp "$ROOT/NOTICE-SpeedTelly.txt" "$ROOT/LICENSE-SpeedTelly-GPL-3.0.txt" "$STAGE/META-INF/licenses/"
VERSION=$(sed -n 's/.*VERSION = "\(.*\)";/\1/p' "$ROOT/src/main/java/dev/slinky/SlinkyMod.java")
sed -i "s/\${version}/$VERSION/; s/\${mcversion}/1.8.9/" "$STAGE/mcmod.info"
jar cfm "$B/Slinky-Remake.jar" "$ROOT/packaging/META-INF/MANIFEST.MF" -C "$STAGE" .
echo "built $B/Slinky-Remake.jar ($(du -h "$B/Slinky-Remake.jar" | cut -f1)), version $VERSION"
