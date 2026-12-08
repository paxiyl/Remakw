package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.placement.PlacementFrame;
import dev.slinky.client.placement.PlacementSelection;
import dev.slinky.client.rotation.RotationService;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.RecoveredUiLayout;
import dev.slinky.script.ScriptCardModule;
import dev.slinky.setting.ChoiceSetting;
import dev.slinky.setting.NumberSetting;
import dev.slinky.setting.Setting;
import dev.slinky.speedtelly.TellyBridge;
import dev.slinky.speedtelly.core.TurnPath;
import java.util.Random;
import net.minecraft.client.settings.GameSettings;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;

/**
 * Speed Telly for 1.8.9. Hold forward on the edge of a platform with blocks in hand and look down along a straight
 * line: the module sprint-jumps off the edge, turns the camera to the end of the line, places the blocks needed to land
 * on, turns back, and does it again until forward is released.
 *
 * Based on Speed Telly by DanielAtias (GPL-3.0-only): the jump cycle ({@code BridgeCycle}) and the turn profile
 * ({@code TurnPath}) come from it, see NOTICE-SpeedTelly.txt. The 1.8.9 flight planning is {@link TellyBridge}.
 */
public final class SpeedTellyModule extends ScriptCardModule {
    private static final int EVENT_TICK = 0;
    private static final int EVENT_FRAME = 1;
    private static final int EVENT_UNLOAD = 26;
    private static final int PRIORITY = 560;

    private final ModuleManager modules;
    private final NumberSetting delay;
    private final NumberSetting turn;
    private final NumberSetting aim;
    private final NumberSetting variation;
    private final NumberSetting minPitch;
    private final ChoiceSetting select;

    private final Random random = new Random();
    private TellyBridge telly;
    private final TellyBridge.Body body = new TellyBridge.Body();
    private boolean running;
    private boolean finishing;
    private int finishTicks;
    private long ticks;
    private float pushedYaw, pushedPitch;
    private boolean keysHeld;
    private int cooldown;

    public SpeedTellyModule(ModuleManager modules) {
        super("speedtelly", "Speed Telly", "Hold forward at an edge: jumps, turns, places a row of blocks and lands on it. Based on Speed Telly by DanielAtias (GPL-3.0).");
        this.modules = modules;
        this.controls.add(new RecoveredUiLayout.Control("Telly bridge", null));
        this.delay = this.add(new NumberSetting("delay", "Place delay", 1.0, 1.0, 2.0, 1.0));
        this.turn = this.add(new NumberSetting("turn", "Turn time", 4.0, 3.0, 6.0, 1.0));
        this.aim = this.add(new NumberSetting("aim", "Aim speed", 55.0, 40.0, 120.0, 5.0));
        this.variation = this.add(new NumberSetting("variation", "Variation", 100.0, 0.0, 100.0, 10.0));
        this.minPitch = this.add(new NumberSetting("minpitch", "Minimum pitch to start", 40.0, 10.0, 80.0, 5.0));
        this.select = this.add(new ChoiceSetting("select", "Select blocks", 1, "Off", "Auto", "Force"));
        this.controls.add(new RecoveredUiLayout.Control(null, this.delay));
        this.controls.add(new RecoveredUiLayout.Control(null, this.turn));
        this.controls.add(new RecoveredUiLayout.Control(null, this.aim));
        this.controls.add(new RecoveredUiLayout.Control(null, this.variation));
        this.controls.add(new RecoveredUiLayout.Control(null, this.minPitch));
        this.controls.add(new RecoveredUiLayout.Control(null, this.select));
    }

    @Override
    public int descriptorFlags() {
        return 0;
    }

    @Override
    public String suffix(Setting<?> setting) {
        if (setting == this.variation) {
            return "%";
        }
        if (setting == this.minPitch) {
            return "°";
        }
        return setting == this.delay || setting == this.turn ? " ticks" : "";
    }

    @Override
    public boolean listens(int type) {
        return type == EVENT_TICK || type == EVENT_FRAME || type == EVENT_UNLOAD;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == EVENT_UNLOAD) {
            this.halt(c);
            return;
        }
        if (e.type == EVENT_FRAME) {
            this.frame(c, e);
        } else {
            this.tick(c);
        }
    }

    // ------------------------------------------------------------------ tick

    private void tick(ClientContext c) {
        PlacementFrame frame = new PlacementFrame.Game(c, this.modules, this);
        if (!frame.ready()) {
            this.halt(c);
            return;
        }
        this.ticks++;
        if (this.cooldown > 0) {
            --this.cooldown;
        }
        GameSettings g = c.minecraft().field_71474_y;
        boolean forwardHeld = KeyState.physical(g.field_74351_w);
        if (!this.running) {
            if (forwardHeld && this.cooldown == 0) {
                this.tryStart(c, frame);
            }
            if (!this.running) {
                return;
            }
        }
        if (!forwardHeld && !this.finishing) {
            // Let the jump in the air finish onto the blocks; stop at once when already standing.
            if (c.player().field_70122_E) {
                this.halt(c);
                return;
            }
            this.finishing = true;
            this.finishTicks = 0;
        }
        if (this.finishing) {
            if (++this.finishTicks > 40 || (c.player().field_70122_E && this.finishTicks > 1)) {
                this.halt(c);
                return;
            }
        }
        int mode = this.select.index();
        if (!frame.heldBlock() && mode > 0) {
            frame.select(mode == 2, false);
        }
        if (!frame.heldBlock()) {
            this.halt(c);
            return;
        }
        this.fill(c);
        TellyBridge.World world = this.worldOf(frame);
        this.telly.tick(this.ticks, this.body, world);
        if (this.telly.failed() || !this.telly.active()) {
            this.halt(c);
            this.cooldown = 10;
            return;
        }
        TellyBridge.Plan plan = this.telly.plan();
        KeyState.set(g.field_74351_w, plan.forward);
        KeyState.set(g.field_74368_y, plan.back);
        KeyState.set(g.field_74370_x, plan.left);
        KeyState.set(g.field_74366_z, plan.right);
        KeyState.set(g.field_74314_A, plan.jump);
        KeyState.set(g.field_151444_V, plan.sprint);
        this.keysHeld = true;
        if (plan.click) {
            this.click(c, frame);
        }
    }

    private void tryStart(ClientContext c, PlacementFrame frame) {
        GameSettings g = c.minecraft().field_71474_y;
        if (!c.player().field_70122_E || c.player().field_70125_A < this.minPitch.floatValue()
                || KeyState.physical(g.field_74311_E) || c.player().field_70154_o != null) {
            return;
        }
        int mode = this.select.index();
        if (!frame.heldBlock() && mode > 0) {
            frame.select(mode == 2, false);
        }
        if (!frame.heldBlock()) {
            return;
        }
        TellyBridge.Settings s = new TellyBridge.Settings();
        s.placeDelay = this.delay.intValue();
        s.turnTicks = this.turn.floatValue();
        s.returnTicks = Math.max(2.5f, this.turn.floatValue() * 0.85f);
        s.stiffness = this.aim.floatValue();
        s.variation = this.variation.floatValue() / 100.0f;
        this.telly = new TellyBridge(s, this.random);
        this.fill(c);
        TellyBridge.World world = this.worldOf(frame);
        if (!this.telly.begin(this.body, world, c.player().field_70125_A) || !this.telly.gapAhead(this.body, 8)) {
            this.telly = null;
            this.cooldown = 5; // facing a diagonal, or nothing to bridge: try again in a moment
            return;
        }
        this.running = true;
        this.finishing = false;
        this.pushedYaw = c.player().field_70177_z;
        this.pushedPitch = c.player().field_70125_A;
    }

    private void fill(ClientContext c) {
        this.body.x = c.player().field_70165_t;
        this.body.y = c.player().field_70163_u;
        this.body.z = c.player().field_70161_v;
        this.body.vx = c.player().field_70159_w;
        this.body.vy = c.player().field_70181_x;
        this.body.vz = c.player().field_70179_y;
        this.body.onGround = c.player().field_70122_E;
        this.body.yaw = c.player().field_70177_z;
        this.body.pitch = c.player().field_70125_A;
    }

    private TellyBridge.World worldOf(final PlacementFrame frame) {
        return new TellyBridge.World() {
            @Override
            public boolean solid(int x, int y, int z) {
                return frame.block(x, y, z) != 0;
            }
        };
    }

    /** Presses use when the crosshair, as the game will compute it for this click, rests on the right face. */
    private void click(ClientContext c, PlacementFrame frame) {
        float yaw = c.player().field_70177_z;
        float pitch = c.player().field_70125_A;
        double yr = Math.toRadians(-yaw) - Math.PI;
        double pr = -Math.toRadians(pitch);
        double cy = Math.cos(yr), sy = Math.sin(yr), cp = -Math.cos(pr), sp = Math.sin(pr);
        Vec3 eye = frame.eye();
        double reach = c.minecraft().field_71442_b.func_78757_d();
        Vec3 to = new Vec3(eye.field_72450_a + sy * cp * reach, eye.field_72448_b + sp * reach, eye.field_72449_c + cy * cp * reach);
        MovingObjectPosition hit = frame.ray(eye, to);
        if (hit == null || hit.field_72313_a != MovingObjectPosition.MovingObjectType.BLOCK) {
            return;
        }
        if (this.telly.acceptHit(hit.func_178782_a().func_177958_n(), hit.func_178782_a().func_177956_o(),
                hit.func_178782_a().func_177952_p(), hit.field_178784_b.func_82601_c(), hit.field_178784_b.func_96559_d(),
                hit.field_178784_b.func_82599_e())) {
            frame.press();
            this.telly.clicked();
        }
    }

    // ------------------------------------------------------------------ frame

    private void frame(ClientContext c, SemanticEvent e) {
        if (!this.running || this.telly == null || !c.inputReady() || !RotationService.claim(PRIORITY)) {
            return;
        }
        float partial = Math.max(0.0f, Math.min(1.0f, e.timerRenderPartialTicks));
        long sample = this.ticks * TurnPath.SAMPLES_PER_TICK + (long) (partial * TurnPath.SAMPLES_PER_TICK);
        float realYaw = c.player().field_70177_z + RotationService.pendingYaw();
        float realPitch = c.player().field_70125_A + RotationService.pendingPitch();
        float[] cam = this.telly.camera(sample);
        float yaw = cam[0], pitch = Math.max(-90.0f, Math.min(90.0f, cam[1]));
        // the player grabbed the mouse: take the view from where it is now
        float off = Math.abs(wrap(realYaw - this.pushedYaw));
        if (off > 12.0f || Math.abs(realPitch - this.pushedPitch) > 12.0f) {
            this.telly.resync(realYaw, realPitch);
            this.pushedYaw = realYaw;
            this.pushedPitch = realPitch;
            return;
        }
        float stepYaw = wrap(yaw - this.pushedYaw);
        RotationService.add(stepYaw, pitch - this.pushedPitch);
        this.pushedYaw += stepYaw;
        this.pushedPitch = pitch;
    }

    private static float wrap(float angle) {
        angle %= 360.0f;
        if (angle >= 180.0f) {
            angle -= 360.0f;
        } else if (angle < -180.0f) {
            angle += 360.0f;
        }
        return angle;
    }

    // ------------------------------------------------------------------ stop

    private void halt(ClientContext c) {
        if (this.keysHeld && c != null && c.minecraft() != null && c.minecraft().field_71474_y != null) {
            GameSettings g = c.minecraft().field_71474_y;
            KeyState.restore(g.field_74351_w);
            KeyState.restore(g.field_74368_y);
            KeyState.restore(g.field_74370_x);
            KeyState.restore(g.field_74366_z);
            KeyState.restore(g.field_74314_A);
            KeyState.restore(g.field_151444_V);
        }
        this.keysHeld = false;
        this.running = false;
        this.finishing = false;
        if (this.telly != null) {
            this.telly.stop();
            this.telly = null;
        }
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.halt(c);
        PlacementSelection.release(this);
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.halt(c);
        PlacementSelection.release(this);
    }
}
