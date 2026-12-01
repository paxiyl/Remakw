# Slinky Remake SRCv3: OpenB4 scripting

## What changed
- **Scripts tab** replaces the "Unload" tab (`GuiAppearance`, `RecoveredGuiScreen`). It holds a **Manager** card (Load scripts, Open folder, View documentation) and one card per loaded script, each with the settings the script registered (buttons, sliders, mode cycles, groups, key binds, colours).
- **Script engine** (`dev.slinky.script`): port of OpenB4's `ScriptManager`/`Script`/`ScriptInvoker`/`ScriptEvents`/`ScriptCrypto`/`ScriptText` (encrypted scripts included) and the whole `ScriptApi` (OpenB4's `ScriptDefaults`) with Minecraft names converted MCP -> SRG by a compiler-based tool, plus the newer API the sample scripts use (`MovementInput`, `Simulation`, groups, `registerKey/Color`, `setRotations`, `canPlaceBlock`, ...).
- **Hooks**: tick/render ticks (`ModuleManager`), key + mouse (`ClientEventBridge`), outgoing/incoming packets (`GameHooks`, `PacketPipeline`), world render (`RenderHooks`), movement yaw (`GameHooks`), and new ASM patches in `SlinkyPatches`: `onUpdateWalkingPlayer` (pre/post motion), `updatePlayerMoveState` (pre/post player input), `handleChat`, `displayGuiScreen`, `spawnEntityInWorld`.
- `ModuleManager` keeps script modules in a separate registry (`scripts()`, `allModules()`), so config, overlay and commands never see them.
- New: `ActionSetting` (button), `GuiWidgets.button/cycle/keyRow`, `InlineModuleSettings.renderScript`.
- Docs/example regenerated: `assets/slinkysemantic/SCRIPTING_API.md`, `ExampleScript.java.txt`.

## B4 timing fix (jump / camera in scripts)
- `onPreUpdate` now fires from a new `EntityPlayerSP.onUpdate` head patch (`ScriptHooks.playerUpdate`), exactly where OpenB4 fires it, instead of at the start of the client tick. Scripts that set keybinds, jump, forward/strafe or camera rotation in `onPreUpdate` now take effect on the same tick, as in B4.

- `MovementInputFromOptions.updatePlayerMoveState` now has its own direct mapping entry, so the `onPostPlayerInput`/`onPrePlayerInput` patch no longer depends on supertype lookup. B4 scripts drive their movement and camera setup from `onPostPlayerInput`.

## Where things live at runtime
- Scripts: `<slinky dir>/scripts/*.java` (names max 14 chars; `_` prefix = skipped)
- No JDK? Put `ecj.jar` in `src/main/resources/dev/slinky/script/` before building (see PUT_ECJ_JAR_HERE.txt). The client unpacks it to `<slinky dir>/lib/ecj-bundled.jar` and uses it automatically. A jar placed by hand in `<slinky dir>/lib/` also works.

## Not carried over / differences
- Script cards (settings, binds, enabled state) are not saved between sessions.
- No KillAura/Lag Range/Backtrack/BedAura/IRC/AntiCheat in Slinky: those API calls return neutral values.
- Shader blur/bloom are no-ops; `roundedRect` is drawn with plain GL.
- `client.setRotations`/`getRotations` rewrite the rotation in the motion packets only; the camera is untouched.

## ScriptHooks overflow fix
- requestTick / scriptRotationTick now start at -1000L instead of Long.MIN_VALUE. tickCounter - Long.MIN_VALUE overflowed negative, so a script rotation always looked active: preMotion sent yaw 0/pitch 0, beginPlace aimed at 0/0, movement used yaw 0 (Grim simulation / preplace flags).

## Bug-fix pass
Found by compiling against real SRG-named 1.8.9 and by fuzzing/round-tripping the pure parts (see `tools/`). Not run in-game.
- **Did not compile / would crash at runtime**
  - `SlinkyPatches.ClassEdits`: iterated ASM's raw `List` as `MethodNode` (compile error with ASM 5.0.3).
  - `ScriptApi.runForgeCommand`: called `ClientCommandHandler.executeCommand`; at runtime the method is `func_71556_a`, so scripts calling it hit `NoSuchMethodError`.
- **Wrong results**
  - `FloatNumeric.exp` lost its `+1` before scaling (`exp(1)` gave 0.718). Used by the font glyph blur kernel.
  - `TrajectoryPrediction.launch`: projectiles start 0.1 *below* the eye like vanilla, the code added 0.1.
  - `RotationMath.movement`: removed a stray `0.99999982` factor on the speed.
  - `VelocityModule` (reduce mode): `acos` of a projection that rounds to slightly above 1 gave NaN and skipped the reduction when facing the knockback head-on. Input is clamped now.
  - `ScaffoldModule`: the place delay was counted per rendered frame (event 0), now per client tick (event 18).
  - `KeyState.physical`: keyboard index bound was `<= 256`, LWJGL only has 0..255.
- **Packets / config / GUI**
  - `PacketPipeline.poll`: a discarded packet ended the whole poll (`return` instead of `continue`), so later packets waited and earlier writes stayed unflushed.
  - `ConfigurationJson`: `/slinky import` (clipboard or file) always threw "C string lacks terminator" because the recovered parser needs a NUL-terminated array. A terminator is appended when missing.
  - `Client Spoof` (no settings, no UI layout) threw `Missing module UI` / NPE when its card was drawn.
  - `InitialSettings.json` had no rows for `ItemEsp+` and `Time Changer`, so those modules stayed on "Choose a value" and could not be enabled. Rows added from `MetadataCatalog.json` saved observations (same basis as every other module).
- **Encoding**: scripts were read with the platform default charset (`ScriptManager.load`, reader also leaked on error) and `NetworkPlayer.getSkinData` decoded with the default charset. Both are UTF-8 now.

## Known, not changed
- `RecoveredRandom.Gaussian` feeds the polar method with `hypot(x, y)` where the textbook method uses `x*x + y*y`, so the output is not unit-variance. Auto Clicker randomisation was tuned around the recovered behaviour, so it is left as is.

## Combat pass 2
- **Event 0 is now once per client tick.** `getMouseOver` runs once per tick *and* once per rendered frame (and again when a script places a block), and every module that listens to event 0 counts in ticks. Fast Place (`20 / max_cps` ticks per click), Clutch click speed, Fake Lag pulses, Criticals' chance roll and Hit Select's calm-tick counter all ran at frame rate, so "CPS" depended on FPS. `GameHooks.beginRay` now dispatches event 0 only when `ticksExisted` changed.
- **Hit Select**: the "solid block above" check looked at the feet block, it now looks at head height (`y + eyeHeight`), matching the reference `Select.java`; in local-time mode an early `return` skipped the "I just attacked" reset for ten ticks after every attack, so a second attack inside that window never restarted the counter.
- **Aim Assist, Combo aim** (new, native): `Combo aim` + `Combo hits` (1-10, default 3). After that many consecutive landed hits ("landed" = the victim's hurt time rose within 10 ticks of the click) the *Mouse pressed* condition is waived; the moment you take damage the combo resets and the condition applies again. Replaces the `ComboAimAssist.java` script idea, no script or patch needed. Rows added to MetadataCatalog / ModuleUi / WidgetMetadata / InitialSettings.
- **Clutch**: aim steps were decided per tick and applied in one frame (a 20 Hz stair step). The step is now queued and released to the camera evenly across the frames of that tick.
- `tools/package.sh` builds `build/Slinky-Remake.jar` (Java 8 class files). `tools/compile.sh` now compiles with `--release 8`.

## Combat pass 3
- **Event 0 fires from the `runTick` ray only** (partial ticks exactly 1.0, once per `ticksExisted`). The first version fired on the first frame call after a tick, where the crosshair ray was still stale.
- **Clutch rotates the real camera now.** It used to request a silent rotation (`event 13`) so your view never moved. It no longer does, and it remembers where the camera was looking when a placement starts and turns back there during the snap-back phase (the old snap-back only worked in silent mode). The per-tick steps are still released evenly across frames.
- **Place Assist** (new script-card module, `PlaceAssistModule`): with a block in hand and the use key held and the crosshair *not* on a block, finds an empty spot near the crosshair that touches a solid block, turns the server-side rotation toward that face (silent, the camera is untouched) and clicks once the crosshair is on it. Settings: Select blocks, Max turn, Search radius, Rotation speed. Script cards are not saved between sessions, like Scaffold.
- Not done: the Clutch behaviour from the short, the block-placement reference and the "auto style" module. The four videos could not be fetched (YouTube's bot check refuses this machine's IP), so those three are still waiting for a description or a cookies file/video files from the user.

## Combat pass 4
- **Auto Style** (new script-card module): when an enemy keeps closing in (range 3-12 blocks, two ticks of shrinking distance) it plays a left/right flick, up/down flick, 180 or 360 with the real camera and finishes with the crosshair on that enemy. Motion is `FlickPath`: smootherstep easing (zero velocity and acceleration at both ends), excursion `sin(pi*ease)`, enemy drift blended in so the last frame lands on where the enemy is *now*, then a short closed-loop lock removes any leftover error. Settings: range, cooldown, chance, the four flick types, speed. `tools/checks/FlickCheck` simulates 4000 flicks at 144 fps against a moving enemy: all end within 0.01 degrees.
- **God Place** (new script-card module, rewrite of the uploaded `FastPlaceMod`/GodPlace): blocks every tick while the use key is held (delay 0-4), face lock, never the bottom face. Fixes over the original: the delay was applied at the END of the tick after the click was processed, the lock used a Forge event that cannot stop 1.8.9's use path (it is a cancelled interaction event here), the "no jump delay" option wrote a field that does nothing (use No Jump Delay), the config loader used the default charset.
- **Hit Select, Skip invulnerable targets** (new, default on): in 1.8 a target keeps invulnerability frames while `hurtResistantTime > 10`. A hit then deals no knockback (at most the damage difference) and still costs your sprint, so it is cancelled outright. Mode logic is unchanged.

## Combat pass 5
- **God Place**: bridging detection (moving, looking down >= 50 degrees, aiming at a block below the feet) switches the face lock off for as long as it holds plus 8 ticks; the lock also expires after `Lock time` ticks (default 12) without a placement, so it cannot outlive the build.
- **Auto Style** now only plays while you are comboing: a flick starts on the tick a hit you landed is confirmed (victim's hurt time rose) once `Combo hits` (default 2) consecutive hits have landed, with cooldown/chance. Being hit, or 1.5 s without a landed hit, ends the combo. The old "enemy runs at you" trigger is gone.
- **Clutch aim is a camera spring now.** The previous version still re-aimed with a capped step every tick, so each new placement target moved the view in a jerk. The target is decided per tick, the camera follows it per frame with a critically damped spring (`AimSpring`): no overshoot, the speed carries over when the target changes (a new placement bends the path instead of snapping), a 0.35 degree dead zone keeps the view still when it is already on the spot, and when the crosshair is already on the block the camera glides to rest. `Base speed` and `Acceleration` set the stiffness: `omega = (8 + 0.2 * speed) * (0.6 + 0.8 * accel)`; default 14 /s, 30 degrees in 0.44 s. `Acceleration strength` no longer does anything.
- **Aim Assist combo aim** turns itself off after 1.5 s (30 ticks) without a landed hit, as well as when you are hit.
- **Hit Select, new mode `Smart`** (new default for fresh configs): attacks every time the target is vulnerable and never when it is not (`Skip invulnerable targets`). No random cancels, no timing windows to tune. `Burst` and `Criticals` are unchanged. Missed-swing cancelling defaults to 0 for fresh configs. An existing saved config keeps its old mode: switch the mode to Smart in the GUI.
- **God Place, Chance** (0-100 %, default 100): after every placement a roll decides whether the next one skips vanilla's 4 tick wait. The first placement of each hold is always sped up. The face lock is not affected by it.

## Hotfix: GUI crash on open
- The `Smart` Hit Select layout put `iframe_guard` before `require_weapon` while the other two layouts put it after, which made the recovered UI order contradictory (`IllegalStateException: Contradictory recovered UI order Hit Select`, thrown when the GUI class loads). The layout now keeps `iframe_guard` last. New check `tools/checks/UiOrderCheck` loads the layout tables, it reproduces the crash against the old data.

## Combat pass 6
- **Auto Style is faster**: flick duration `0.14 s + degrees/1700` (was `0.22 s + degrees/1100`), closed-loop lock gain 32/s over at most 0.12 s, `Flick speed` default 1.3 (range 0.5-3.0). At default a side flick takes about 0.2 s and a 360 about 0.3 s.
- **Clutch camera uses `HumanAim`** instead of the plain spring: a reaction delay (0.05-0.11 s) before a move from rest, a first-order filter on the aim target (speed starts at zero with zero acceleration, so the speed is a bell, not an exponential), a slightly underdamped spring (tiny overshoot that settles back), pitch a little slower than yaw so the path curves, and aim-point jitter under one degree is held back from the camera. Default move: starts after 0.08 s, 90 % of a 30 degree turn after 0.35 s, settled after 0.44 s, peak 150 deg/s. `tools/checks/HumanAimCheck` covers overshoot, smooth start, early peak, retarget continuity and jitter hold.

## Combat pass 7: Clutch regression fix
- **Reverted:** planning placements on a predicted position ahead of the player (a cell ahead of the player usually has no support block next to it, so nothing could be placed), the lagging aim point (the crosshair has to sit on the chosen face to click, a point that chases it never lines up) and the removal of nothing else. The search runs on the real player box again and the camera aims straight at the chosen point; `HumanAim` supplies the smoothness.
- **Kept:** camera stiffness scales with horizontal speed (0.8x slow to 1.6x at 0.33 blocks/tick), the prediction helpers (`State.predict`, `State.lead`) stay with their check but are not used by the search.
- **Faster camera:** `omega = (14 + 0.35 * Base speed) * (0.6 + 0.8 * Acceleration)` (default 24.5, was 14); reaction delay before a move from rest is 20-45 ms (was 50-110 ms). A 30 degree turn is 90 % done after 0.22 s and settled after 0.28 s. `HumanAim.step` now takes the reaction delay in seconds.

## Combat pass 8
- **Crash `Game glyph scratch budget exceeded`** (Notifications text with a resource-pack font): bitmap font glyphs were built as one contour per pixel and rasterised within the recovered 96 kB TrueType scratch budget, which a HD font sheet exceeds. Glyphs are now built per horizontal run of pixels, sampled on the vanilla 8x8 / 16x16 grid whatever the sheet resolution (a 64 px cell sheet gives the vanilla outline), and the game-font scratch budget is 64 MB. `GlyphShapeCheck` proves the merged outline renders identically to one square per pixel and that a solid 64 px glyph fits even the old budget.
- **Teams**: `trailingColor` accepted any letter a-f or digit of a plain name as a colour code ("Steve" gave `e`), so players without formatting got an arbitrary colour and never matched their team; it now only returns a real `section + colour` code and `f` otherwise. Players in the same scoreboard team with a coloured prefix are also matched directly. `TeamsCheck` covers the parsing. Not verified on a team server.
- **Clutch, diagonal**: while moving diagonally the module keeps using the same face axis as the previous block (a staircase instead of alternating x and z faces, which threw the aim point back and forth) and the camera's yaw target filter is heavier (0.11 s instead of 0.04 s) so the two alternating aim points are averaged.
- **Hit Select, Compensate ping** (new, default on): the hurt time you see is one trip behind the server and your attack takes another trip back, so the invulnerability guard opens `ping / 66 ms` ticks (0-3) early, using your own tab-list latency. Without it every combo hit is about one round trip late.

## Combat pass 9
- **Crash risk fixed: overlay labels.** `StatusText.label` indexes a label table recovered from the original (Hit Select: 2 labels, Aim Assist: 4). The `Smart` Hit Select mode added earlier had no label, so the overlay would throw `IndexOutOfBounds` the moment it was selected; `Human` would have done the same. Labels added, lookup falls back to the option number, and `tools/checks/StatusLabelCheck` compares every label table with the choice options (it fails on the previous data).
- **Aim Assist, mode `Human`** (new): `HumanTracker` chases the target like a hand on a mouse. Perception delay 0.07-0.17 s (slowly varying, plus 80-170 ms to notice a new target), intermittent minimum-jerk submovements that cover about 90 % of the error with end point noise proportional to the distance, corrective submovements after 40-100 ms pauses, Fitts-style durations, anticipation of a moving target, weaker vertical aim, slow drift, a tremor of a few hundredths of a degree and rare attention lapses. Horizontal speed sets the quickness (15 = 1.0), vertical speed the share of vertical error corrected (0 = none, like the other modes), randomization the looseness (0.5 = typical). `HumanTrackerCheck`: lands within 0.16 degrees on average on a still target, never twice the same, reaction 110-200 ms, trails a 70 deg/s target by about 8 degrees, peak 700 deg/s. The video could not be fetched, the model follows published mouse-movement research, not that video.
- **Hit Select**: `Server hit window` (3-10 ticks, default 10): half of the server's damage immunity; the guard holds hits while the target's client-side i-frames are above `20 - window` (plus the ping lead). On a server with shortened immunity the old fixed 10 held every combo hit several ticks too long. `/slinky hitselect` prints what the module did (allowed / held back and why, last 10 decisions, with the target's i-frame count and the threshold); `/slinky hitselect clear` resets it.
- **Clutch**:
  - The aim point for the block straight under the player was at world height 1.0 (the recovered code lost `cy +`), so straight-down clutches looked at the wrong spot unless the player was near the floor. It is the top of the support block now.
  - A click is accepted when the crosshair target puts the block into the planned cell, from any face; before it had to be the single chosen support and face, so the clutch waited with a perfectly good face under the crosshair (this is the main reason for dropping).
  - Dynamic speed: urgency = ticks until the feet fall to the top of the support block under vanilla gravity (3 or fewer = 1, 9 or more = 0). Urgent: the camera is up to 2.4x stiffer, the target filters are 70 % shorter and the reaction delay is gone. Calm and rising: gentle.

## Combat pass 10: Human aim calibrated on the supplied clip
- The clip (3 min 17 s, 854x480 at 15 fps, 1.8 PvP and BedWars footage) was analysed by measuring the global camera motion of every frame (phase correlation on the central region, HUD excluded, 61 % of frames reliable; speeds assume a 102 degree horizontal field of view). 151 camera movements: median amplitude 6 degrees in 0.13 s, peak speed in the middle of the movement (mean position 0.53), duration about `0.195 s + 4.2 ms per degree`, median pause between movements 0.5 s, 20 % of movements are followed by a reversal within 0.3 s (corrections), pitch and yaw speeds about equal. 15 fps and motion blur hide the fastest flicks, so peak speeds are underestimates.
- `HumanTracker`: submovement duration `0.11 s + 4.5 ms per degree` (was `0.09 s + 2 ms`), vertical gain up to 0.95 (was 0.9), and a continuous smooth-pursuit component (90 % of the perceived target speed after the target was noticed) that the submovements only correct in position. Pursuit brings the tracking error on a 70 deg/s target from 11 to 2.3 degrees; a still target is hit within 0.5 degrees on average with a 150-250 ms reaction.
