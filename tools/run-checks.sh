#!/usr/bin/env bash
# Headless regression checks (no game needed): numeric port vs StrictMath, rotation math, config round trips,
# module registration / UI layouts / initial settings, packet pipeline ordering, and every ASM patch against the
# real 1.8.9 bytecode. Run after tools/compile.sh.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; B="$ROOT/build"
CP="$B/classes:$ROOT/src/main/resources:$(cat "$B/classpath.txt")"
OUT="$B/checks"; rm -rf "$OUT"; mkdir -p "$OUT"
javac -nowarn -cp "$CP" -d "$OUT" "$ROOT"/tools/checks/*.java
for t in NumFuzz MathFuzz FW Init Integ CfgRT ImportTest PipeTest HitSelectCheck FlickCheck SpringCheck UiOrderCheck HumanAimCheck ClutchPlanCheck dev.slinky.client.render.GlyphShapeCheck TeamsCheck StatusLabelCheck HumanTrackerCheck StrafeTrackCheck MultiPointCheck AugustusPortCheck TellySim; do
  echo "== $t"; java -cp "$OUT:$CP" "$t" 2>&1 | grep -v -e 'Picked up' -e PlatformDependent -e '^INFO' || true
done
echo "== PatchCheck (a swingItem miss is expected here: the test jar leaves inherited calls unresolved)"
java -cp "$OUT:$CP" PatchCheck "$B/mc/mc-srg.jar" "$B/mc/forge-srg.jar" "$ROOT/packaging/dev/slinky/inject/mappings.txt" 2>&1 | grep -e MISMATCH -e MISSING -e 'NO METHOD' -e PROBLEMS
