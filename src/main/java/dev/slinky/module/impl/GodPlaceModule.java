package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.MinecraftFields;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.action.ActionAccess;
import dev.slinky.client.placement.PlacementFrame;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.RecoveredUiLayout;
import dev.slinky.script.ScriptCardModule;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.ChoiceSetting;
import dev.slinky.setting.NumberSetting;
import dev.slinky.setting.Setting;
import net.minecraft.util.EnumFacing;
import net.minecraft.util.MovingObjectPosition;

/**
 * God Place (a rewrite of the standalone GodPlace mod): hold the use key with a block in hand and blocks go down every
 * tick (vanilla waits 4 ticks between placements while the key is held), always onto the same face of the block you
 * were aiming at when you started, never onto a bottom face.
 *
 * Differences from the original mod: it ran the delay logic at the END of the client tick, after the click had already
 * been processed (so the first tick was always slow); the lock was a Forge interact event that could not stop the
 * attack/use path of 1.8.9 reliably; the "no jump delay" option wrote a field that does nothing (use the No Jump Delay
 * module). Here the delay is applied at the start of the tick, right before the keys are processed, and the face lock
 * cancels the use itself.
 */
public final class GodPlaceModule extends ScriptCardModule {
    private static final int EVENT_TICK = 0;
    private static final int EVENT_INTERACT = 14;
    private static final int EVENT_AFTER_INTERACT = 15;
    private static final int EVENT_UNLOAD = 26;

    private final ModuleManager modules;
    private final NumberSetting delay;
    private final BooleanSetting lockFace;
    private final BooleanSetting noBottom;
    private final ChoiceSetting select;
    private final NumberSetting lockTime;
    private final NumberSetting chance;

    private EnumFacing lockedFace;
    private int idleTicks;
    private int bridgeHold;
    private boolean fast = true;

    public GodPlaceModule(ModuleManager modules) {
        super("godplace", "God Place", "Places a block every tick while the use key is held, always on the same face.");
        this.modules = modules;
        this.controls.add(new RecoveredUiLayout.Control("Placement", null));
        this.delay = this.add(new NumberSetting("delay", "Place delay", 0.0, 0.0, 4.0, 1.0));
        this.lockFace = this.add(new BooleanSetting("lock", "Lock face", true));
        this.noBottom = this.add(new BooleanSetting("nobottom", "Never place on bottom faces", true));
        this.select = this.add(new ChoiceSetting("select", "Select blocks", 0, "Off", "Auto", "Force"));
        this.lockTime = this.add(new NumberSetting("locktime", "Lock time", 12.0, 5.0, 40.0, 1.0));
        this.chance = this.add(new NumberSetting("chance", "Chance", 100.0, 0.0, 100.0, 5.0));
        this.controls.add(new RecoveredUiLayout.Control(null, this.delay));
        this.controls.add(new RecoveredUiLayout.Control(null, this.lockFace));
        this.controls.add(new RecoveredUiLayout.Control(null, this.noBottom));
        this.controls.add(new RecoveredUiLayout.Control(null, this.select));
        this.controls.add(new RecoveredUiLayout.Control(null, this.lockTime));
        this.controls.add(new RecoveredUiLayout.Control(null, this.chance));
    }

    @Override
    public int descriptorFlags() {
        return 0;
    }

    @Override
    public String suffix(Setting<?> setting) {
        if (setting == this.chance) {
            return "%";
        }
        return setting == this.delay || setting == this.lockTime ? " ticks" : "";
    }

    @Override
    public boolean listens(int type) {
        return type == EVENT_TICK || type == EVENT_INTERACT || type == EVENT_AFTER_INTERACT || type == EVENT_UNLOAD;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == EVENT_UNLOAD) {
            this.lockedFace = null;
            return;
        }
        PlacementFrame frame = new PlacementFrame.Game(c, this.modules, this);
        if (!frame.ready()) {
            this.lockedFace = null;
            return;
        }
        boolean held = KeyState.physical(c.minecraft().field_71474_y.field_74313_G);
        if (e.type == EVENT_TICK) {
            if (!held) {
                this.lockedFace = null;
                this.idleTicks = 0;
                this.bridgeHold = 0;
                this.fast = true; // the first placement of every hold is always sped up
                return;
            }
            if (this.bridging(c, frame.hit())) {
                this.bridgeHold = 8; // stays "bridging" for a few ticks so a single look away does not flip it
            } else if (this.bridgeHold > 0) {
                --this.bridgeHold;
            }
            if (this.bridgeHold > 0) {
                this.lockedFace = null;
            } else if (this.lockedFace != null && ++this.idleTicks > this.lockTime.intValue()) {
                this.lockedFace = null; // nothing was placed for a while: the lock must not outlive the build
            }
            int sel = this.select.index();
            if (!frame.heldBlock() && sel > 0) {
                frame.select(sel == 2, false);
            }
            if (frame.heldBlock() && this.fast) {
                int limit = this.delay.intValue();
                if (MinecraftFields.rightClickDelay(c.minecraft()) > limit) {
                    MinecraftFields.setRightClickDelay(c.minecraft(), limit);
                }
            }
            return;
        }
        if (e.active || !frame.heldBlock()) {
            return; // attacks and non-block items are none of our business
        }
        MovingObjectPosition hit = frame.hit();
        if (hit == null || hit.field_72313_a != MovingObjectPosition.MovingObjectType.BLOCK) {
            return;
        }
        EnumFacing face = hit.field_178784_b;
        boolean locking = this.lockFace.isEnabled() && this.bridgeHold == 0;
        if (e.type == EVENT_INTERACT) {
            if ((this.noBottom.isEnabled() && face == EnumFacing.DOWN)
                    || (locking && this.lockedFace != null && face != this.lockedFace)) {
                e.cancelled = true;
            }
        } else {
            this.idleTicks = 0;
            // Chance: rolled after every placement, decides whether the NEXT one skips vanilla's 4 tick wait.
            this.fast = RecoveredRandom.SHARED.chance(this.chance.floatValue() / 100.0f);
            if (held && locking && this.lockedFace == null && !(this.noBottom.isEnabled() && face == EnumFacing.DOWN)) {
                this.lockedFace = face;
            }
        }
    }

    /**
     * Bridging = moving, looking down and aiming at a block below the feet. Bridging needs every face the crosshair can
     * reach, so the lock is off while it is true.
     */
    private boolean bridging(ClientContext c, MovingObjectPosition hit) {
        if (hit == null || hit.field_72313_a != MovingObjectPosition.MovingObjectType.BLOCK) {
            return false;
        }
        double speed = Math.hypot(c.player().field_70159_w, c.player().field_70179_y);
        boolean lookingDown = c.player().field_70125_A >= 50.0f;
        boolean below = hit.func_178782_a().func_177956_o() <= (int) Math.floor(c.player().field_70163_u) - 1;
        return speed > 0.03 && lookingDown && below;
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.lockedFace = null;
        this.idleTicks = 0;
        this.bridgeHold = 0;
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.lockedFace = null;
        this.idleTicks = 0;
        this.bridgeHold = 0;
    }
}
