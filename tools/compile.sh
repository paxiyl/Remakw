#!/usr/bin/env bash
# Compiles every source against the SRG classpath. Output: build/classes
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; B="$ROOT/build"
[ -f "$B/classpath.txt" ] || "$ROOT/tools/setup-classpath.sh"
rm -rf "$B/classes"; mkdir -p "$B/classes"
find "$ROOT/src/main/java" -name '*.java' > "$B/sources.txt"
javac --release 8 -proc:none -nowarn -encoding UTF-8 -d "$B/classes" -cp "$(cat "$B/classpath.txt")" @"$B/sources.txt"
echo "compiled $(wc -l < "$B/sources.txt") files"
