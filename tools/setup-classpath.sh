#!/usr/bin/env bash
# Builds the compile classpath: Minecraft 1.8.9 and Forge 11.15.1.2318 remapped to SRG names
# (func_xxxx / field_xxxx), which is what this client is written against.
# Needs: bash, curl, python3, a JDK 17+, network access to piston-meta.mojang.com, launcher.mojang.com,
# libraries.minecraft.net, maven.minecraftforge.net and repo1.maven.org. Output: build/classpath.txt
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
B="$ROOT/build"; MC="$B/mc"; LIB="$B/libs"
mkdir -p "$MC/lib" "$LIB" "$B/remap"
FORGE=1.8.9-11.15.1.2318-1.8.9

get() { # url dest
  [ -s "$2" ] && return 0
  for i in 1 2 3 4; do curl -fsSL -m 180 -o "$2" "$1" && [ "$(stat -c%s "$2")" -gt 1000 ] && return 0; sleep 4; done
  echo "download failed: $1" >&2; return 1
}

central() { get "https://repo1.maven.org/maven2/$1" "$LIB/$(basename "$1")"; }
central org/ow2/asm/asm/5.0.3/asm-5.0.3.jar
central org/ow2/asm/asm-tree/5.0.3/asm-tree-5.0.3.jar
central org/ow2/asm/asm-commons/5.0.3/asm-commons-5.0.3.jar

get https://piston-meta.mojang.com/mc/game/version_manifest_v2.json "$MC/manifest.json"
URL=$(python3 -c "import json;print([v['url'] for v in json.load(open('$MC/manifest.json'))['versions'] if v['id']=='1.8.9'][0])")
get "$URL" "$MC/1.8.9.json"
python3 - "$MC" <<'PY'
import json, os, subprocess, sys
mc = sys.argv[1]
d = json.load(open(os.path.join(mc, '1.8.9.json')))
jobs = [(d['downloads']['client']['url'], os.path.join(mc, 'client.jar'))]
for l in d['libraries']:
    a = l.get('downloads', {}).get('artifact')
    if a and not any(x in a['url'] for x in ('2.9.2-nightly', 'twitch', 'realms', 'lwjgl-platform')):
        jobs.append((a['url'], os.path.join(mc, 'lib', os.path.basename(a['url']))))
jobs.append(('https://libraries.minecraft.net/net/minecraft/launchwrapper/1.12/launchwrapper-1.12.jar', os.path.join(mc, 'lib', 'launchwrapper-1.12.jar')))
for url, dest in jobs:
    if not os.path.exists(dest) or os.path.getsize(dest) < 1000:
        subprocess.check_call(['curl', '-fsSL', '-m', '180', '-o', dest, url])
PY
get "https://maven.minecraftforge.net/net/minecraftforge/forge/$FORGE/forge-$FORGE-universal.jar" "$MC/forge-universal.jar"

# FML ships the obfuscated -> SRG name table as an LZMA blob inside the universal jar
python3 - "$MC" <<'PY'
import lzma, sys, zipfile, os
mc = sys.argv[1]
raw = zipfile.ZipFile(os.path.join(mc, 'forge-universal.jar')).read('deobfuscation_data-1.8.9.lzma')
open(os.path.join(mc, 'joined.srg'), 'wb').write(lzma.LZMADecompressor(format=lzma.FORMAT_ALONE).decompress(raw))
PY

ASM="$LIB/asm-5.0.3.jar:$LIB/asm-tree-5.0.3.jar:$LIB/asm-commons-5.0.3.jar"
javac -nowarn -cp "$ASM" -d "$B/remap" "$ROOT/tools/Remap.java"
java -cp "$B/remap:$ASM" Remap "$MC/joined.srg" "$MC/client.jar" "$MC/mc-srg.jar"
java -cp "$B/remap:$ASM" Remap "$MC/joined.srg" "$MC/forge-universal.jar" "$MC/forge-srg.jar"

{ echo -n "$MC/mc-srg.jar:$MC/forge-srg.jar:$ASM:"; ls "$MC"/lib/*.jar | tr '\n' ':'; } > "$B/classpath.txt"
echo "classpath written to $B/classpath.txt"
