# Build and check tooling

This client is written against Forge 1.8.9 with **SRG names** (`func_71410_x`, `field_71439_g`), so it only compiles against
Minecraft/Forge jars remapped to SRG. These scripts reproduce that classpath and run the headless checks.

```
tools/setup-classpath.sh   # downloads MC 1.8.9 + libs + Forge 11.15.1.2318, remaps them to SRG -> build/classpath.txt
tools/compile.sh           # javac over src/main/java -> build/classes
tools/run-checks.sh        # headless regression checks (see below)
```

Needs bash, curl, python3 and a JDK 17+. Hosts used: piston-meta.mojang.com, launcher.mojang.com, libraries.minecraft.net,
maven.minecraftforge.net, repo1.maven.org. `build/` is git-ignored.

The remapper (`Remap.java`) maps by declaring owner only, so a call to an inherited method through a subclass keeps its
obfuscated name in the *test* jar. That is a limit of the test jar, not of the client (FML remaps correctly at runtime).

## What `run-checks.sh` covers

| check | what it proves |
|---|---|
| `NumFuzz` | the libm port in `client/numeric` (sin/cos/sqrt/log/exp/round/trunc/fmod/scalb) agrees with `StrictMath` |
| `MathFuzz` | `RecoveredMath.ceiling`, `RotationMath.wrap/movement` (vs vanilla `moveFlying`), `AimNoise` continuity |
| `FW` | fixed-width multiply-high and profile age/day math |
| `Init` | every setting of every module gets an initial value and every module can be enabled |
| `Integ` | all 69 modules construct, every UI layout resolves, every setting survives encode/decode |
| `CfgRT` | save a fully configured manager, load it into a fresh one. The 9 reported differences are by design: they are modules whose descriptor flags exclude on-state / binding / hold from the profile, and lists that normalise to empty |
| `ImportTest` | `/slinky import` style raw bytes (no NUL terminator) parse |
| `PipeTest` | packet pipeline keeps order and releases/discards held packets |
| `PatchCheck` | every ASM patch in `SlinkyPatches` finds its method and expected number of injection points in real 1.8.9 bytecode (vanilla only, Forge binpatches are not applied) |

None of this runs the game. In-game behaviour is untested.
