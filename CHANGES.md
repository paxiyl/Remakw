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
