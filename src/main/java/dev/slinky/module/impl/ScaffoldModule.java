package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.placement.PlacementFrame;
import dev.slinky.client.placement.PlacementSelection;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.inject.Platform;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.RecoveredUiLayout;
import dev.slinky.script.ScriptCardModule;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.ChoiceSetting;
import dev.slinky.setting.NumberSetting;
import dev.slinky.setting.Setting;
import net.minecraft.client.settings.GameSettings;
import net.minecraft.util.BlockPos;
import net.minecraft.util.EnumFacing;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;

/**
 * Scaffold: automatically bridges for you.
 *
 * Ported from the behaviour of the original Breeze Scaffold (modes Vanilla / Ninja / Telly),
 * rebuilt on Slinky's own PlacementFrame + RotationService instead of raw packets:
 * event 18 picks a placement and publishes a rotation, event 0 right-clicks only when the
 * vanilla crosshair ray really is on the chosen support face.
 */
public final class ScaffoldModule extends ScriptCardModule {
    private static final int EVENT_TICK = 0;
    private static final int EVENT_ROTATE = 18;
    private static final int EVENT_UNLOAD = 26;

    private static final int MODE_SIMPLE = 0;
    private static final int MODE_NINJA = 1;
    private static final int MODE_TELLY = 2;

    private static final double REACH = 4.5;
    private static final EnumFacing[] SUPPORT_FACES = {EnumFacing.DOWN, EnumFacing.NORTH, EnumFacing.SOUTH, EnumFacing.WEST, EnumFacing.EAST};

    /** Block ids that can be built over (air, liquids, replaceable plants). */
    private static final int[] REPLACEABLE = {0, 8, 9, 10, 11, 31, 32, 51, 106};
    /** Replaceable ids plus decoration that cannot be clicked as a support block. */
    private static final int[] NOT_SUPPORT = {6, 27, 28, 37, 38, 39, 40, 50, 55, 59, 63, 65, 66, 68, 69, 70, 72, 75, 76, 77, 83, 90, 104, 105, 115, 131, 132, 141, 142, 143, 171, 175};

    private final ModuleManager modules;
    private final ChoiceSetting mode;
    private final ChoiceSetting select;
    private final NumberSetting delay;
    private final NumberSetting speed;
    private final NumberSetting extend;
    private final NumberSetting jitter;
    private final BooleanSetting autoJump;

    private boolean armed;
    private int cooldown;
    private int supportX;
    private int supportY;
    private int supportZ;
    private EnumFacing supportFace;
    private boolean jumpHeld;

    public ScaffoldModule(ModuleManager modules) {
        super("scaffold", "Scaffold", "Automatically bridges for you.");
        this.modules = modules;
        this.controls.add(new RecoveredUiLayout.Control("Bridging", null));
        this.mode = this.add(new ChoiceSetting("mode", "Mode", MODE_NINJA, "Simple", "Ninja", "Telly"));
        this.select = this.add(new ChoiceSetting("select", "Select blocks", 1, "Off", "Auto", "Force"));
        this.delay = this.add(new NumberSetting("delay", "Place delay", 1.0, 0.0, 10.0, 1.0));
        this.extend = this.add(new NumberSetting("extend", "Extend", 1.0, 0.0, 3.0, 1.0));
        this.autoJump = this.add(new BooleanSetting("autojump", "Auto jump (Telly)", true));
        this.controls.add(new RecoveredUiLayout.Control(null, this.mode));
        this.controls.add(new RecoveredUiLayout.Control(null, this.select));
        this.controls.add(new RecoveredUiLayout.Control(null, this.delay));
        this.controls.add(new RecoveredUiLayout.Control(null, this.extend));
        this.controls.add(new RecoveredUiLayout.Control(null, this.autoJump));
        this.controls.add(new RecoveredUiLayout.Control("Rotation", null));
        this.speed = this.add(new NumberSetting("speed", "Rotation speed", 120.0, 30.0, 180.0, 5.0));
        this.jitter = this.add(new NumberSetting("jitter", "Aim jitter", 0.1, 0.0, 0.4, 0.05));
        this.controls.add(new RecoveredUiLayout.Control(null, this.speed));
        this.controls.add(new RecoveredUiLayout.Control(null, this.jitter));
    }

    /** Not part of the recovered catalog: behave like a script card (bindable, on-state not auto-restored). */
    @Override
    public int descriptorFlags() {
        return 0;
    }

    @Override
    public String suffix(Setting<?> setting) {
        if (setting == this.delay) {
            return " ticks";
        }
        if (setting == this.speed) {
            return "\u00b0";
        }
        if (setting == this.extend) {
            return " blocks";
        }
        return "";
    }

    @Override
    public boolean listens(int type) {
        return type == EVENT_TICK || type == EVENT_ROTATE || type == EVENT_UNLOAD;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == EVENT_UNLOAD) {
            this.reset(c);
            return;
        }
        PlacementFrame.Game frame = new PlacementFrame.Game(c, this.modules, this);
        try {
            if (e.type == EVENT_ROTATE) {
                this.update(c, frame);
            } else if (e.type == EVENT_TICK) {
                this.tick(frame);
            }
        } catch (Throwable failure) {
            Platform.log("Scaffold failed, disabling", failure);
            this.reset(c);
            frame.disable();
        }
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.reset(c);
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.reset(c);
    }

    private void reset(ClientContext c) {
        this.armed = false;
        this.cooldown = 0;
        this.supportFace = null;
        this.releaseJump(c);
        PlacementSelection.release(this);
    }

    // ------------------------------------------------------------------ per tick

    /** Event 0: right-click only if the crosshair is on the support face chosen by the last update. */
    private void tick(PlacementFrame frame) {
        if (!this.armed || this.supportFace == null || !frame.ready()) {
            return;
        }
        if (this.cooldown > 0) {
            return; // counted down once per client tick in update(); this event runs every rendered frame
        }
        MovingObjectPosition hit = frame.hit();
        if (hit == null || hit.field_72313_a != MovingObjectPosition.MovingObjectType.BLOCK) {
            return;
        }
        BlockPos block = hit.func_178782_a();
        if (block.func_177958_n() == this.supportX && block.func_177956_o() == this.supportY
                && block.func_177952_p() == this.supportZ && hit.field_178784_b == this.supportFace) {
            frame.press();
            this.cooldown = (int) this.delay.floatValue();
        }
    }

    /** Event 18: choose where to place and rotate toward it. */
    private void update(ClientContext c, PlacementFrame frame) {
        this.armed = false;
        if (this.cooldown > 0) {
            --this.cooldown;
        }
        if (!frame.ready() || frame.mounted()) {
            this.releaseJump(c);
            return;
        }
        int m = this.mode.index();
        boolean ground = frame.ground();
        if (m == MODE_TELLY && this.autoJump.isEnabled()) {
            this.assistJump(c, ground);
        } else {
            this.releaseJump(c);
        }
        if (m == MODE_TELLY && ground) {
            return; // telly only rotates and places while airborne
        }

        int sel = this.select.index();
        if (!frame.heldBlock() && sel > 0) {
            frame.select(sel == 2, false);
        }
        if (!frame.heldBlock()) {
            return;
        }

        Vec3 pos = frame.position();
        double[] vel = frame.velocity();
        int tx = (int) Math.floor(pos.field_72450_a);
        int ty = (int) Math.floor(pos.field_72448_b) - 1;
        int tz = (int) Math.floor(pos.field_72449_c);
        int reach = (int) this.extend.floatValue();
        if (reach > 0 && Math.hypot(vel[0], vel[2]) > 0.02) {
            if (Math.abs(vel[0]) > Math.abs(vel[2])) {
                tx += (vel[0] > 0.0 ? 1 : -1) * reach;
            } else {
                tz += (vel[2] > 0.0 ? 1 : -1) * reach;
            }
        }
        if (!this.replaceable(frame, tx, ty, tz)) {
            return; // the block we want is already there
        }

        float curYaw = frame.yaw() + frame.offsetYaw();
        float curPitch = frame.pitch() + frame.offsetPitch();
        float backYaw = Math.hypot(vel[0], vel[2]) > 0.02
                ? (float) (Math.atan2(vel[2], vel[0]) * 180.0 / Math.PI - 90.0) + 180.0f
                : frame.yaw() + 180.0f;
        Candidate best = this.search(frame, tx, ty, tz, frame.eye(), curYaw, curPitch, backYaw, m);
        if (best == null) {
            return;
        }

        float maxStep = this.speed.floatValue();
        float dYaw = RotationMath.clamp(-maxStep, maxStep, RotationMath.wrap(best.yaw - curYaw));
        float dPitch = RotationMath.clamp(-maxStep, maxStep, best.pitch - curPitch);
        if (frame.claim(900)) {
            frame.publish(dYaw, dPitch);
            this.supportX = best.sx;
            this.supportY = best.sy;
            this.supportZ = best.sz;
            this.supportFace = best.face;
            this.armed = true;
        }
    }

    // ------------------------------------------------------------------ placement search

    private static final class Candidate {
        int sx;
        int sy;
        int sz;
        EnumFacing face;
        float yaw;
        float pitch;
        double score;
    }

    /**
     * Looks near the wanted block for an empty spot that touches a solid block, and picks the
     * support face that is reachable, visible and cheapest to aim at for the current mode.
     */
    private Candidate search(PlacementFrame frame, int tx, int ty, int tz, Vec3 eye, float curYaw, float curPitch, float backYaw, int m) {
        Candidate best = null;
        for (int dy = 0; dy >= -1; --dy) {
            for (int dx = -2; dx <= 2; ++dx) {
                for (int dz = -2; dz <= 2; ++dz) {
                    int px = tx + dx;
                    int py = ty + dy;
                    int pz = tz + dz;
                    if (!this.replaceable(frame, px, py, pz)) {
                        continue;
                    }
                    double distance = (dx * dx + dz * dz + 4 * dy * dy) * 10.0;
                    for (EnumFacing side : SUPPORT_FACES) {
                        int sx = px + side.func_82601_c();
                        int sy = py + side.func_96559_d();
                        int sz = pz + side.func_82599_e();
                        if (!this.solid(frame, sx, sy, sz)) {
                            continue;
                        }
                        EnumFacing face = opposite(side);
                        Vec3 point = this.facePoint(sx, sy, sz, face);
                        if (RotationMath.distance(eye, point) > REACH || !this.visible(frame, eye, point, sx, sy, sz, face)) {
                            continue;
                        }
                        float[] aim = RotationMath.angles(eye, point);
                        float yaw = aim[0];
                        float pitch = RotationMath.clamp(-90.0f, 90.0f, aim[1]);
                        double turn = Math.abs(RotationMath.wrap(yaw - curYaw)) / 180.0 + Math.abs(pitch - curPitch) / 90.0;
                        double score = distance + (m == MODE_NINJA
                                ? Math.abs(RotationMath.wrap(yaw - backYaw)) / 180.0 + 0.25 * turn
                                : turn);
                        if (best == null || score < best.score) {
                            if (best == null) {
                                best = new Candidate();
                            }
                            best.sx = sx;
                            best.sy = sy;
                            best.sz = sz;
                            best.face = face;
                            best.yaw = yaw;
                            best.pitch = pitch;
                            best.score = score;
                        }
                    }
                }
            }
        }
        return best;
    }

    /** Centre of the clicked face, nudged by the jitter setting along the face. */
    private Vec3 facePoint(int sx, int sy, int sz, EnumFacing face) {
        double nx = face.func_82601_c();
        double ny = face.func_96559_d();
        double nz = face.func_82599_e();
        float j = this.jitter.floatValue();
        double ox = nx == 0.0 ? RecoveredRandom.SHARED.interval(-1.0f, 1.0f) * j : 0.0;
        double oy = ny == 0.0 ? RecoveredRandom.SHARED.interval(-1.0f, 1.0f) * j : 0.0;
        double oz = nz == 0.0 ? RecoveredRandom.SHARED.interval(-1.0f, 1.0f) * j : 0.0;
        return new Vec3(sx + 0.5 + 0.5 * nx + ox, sy + 0.5 + 0.5 * ny + oy, sz + 0.5 + 0.5 * nz + oz);
    }

    /** True when a ray from the eye to the face point really lands on that face of that block. */
    private boolean visible(PlacementFrame frame, Vec3 eye, Vec3 point, int sx, int sy, int sz, EnumFacing face) {
        Vec3 inside = new Vec3(point.field_72450_a - 0.1 * face.func_82601_c(),
                point.field_72448_b - 0.1 * face.func_96559_d(),
                point.field_72449_c - 0.1 * face.func_82599_e());
        MovingObjectPosition ray = frame.ray(eye, inside);
        if (ray == null || ray.field_72313_a != MovingObjectPosition.MovingObjectType.BLOCK) {
            return false;
        }
        BlockPos hit = ray.func_178782_a();
        return hit.func_177958_n() == sx && hit.func_177956_o() == sy && hit.func_177952_p() == sz && ray.field_178784_b == face;
    }

    private boolean replaceable(PlacementFrame frame, int x, int y, int z) {
        return contains(REPLACEABLE, frame.block(x, y, z));
    }

    private boolean solid(PlacementFrame frame, int x, int y, int z) {
        int id = frame.block(x, y, z);
        return !contains(REPLACEABLE, id) && !contains(NOT_SUPPORT, id);
    }

    private static boolean contains(int[] ids, int id) {
        for (int value : ids) {
            if (value == id) {
                return true;
            }
        }
        return false;
    }

    private static EnumFacing opposite(EnumFacing face) {
        for (EnumFacing other : EnumFacing.values()) {
            if (other.func_82601_c() == -face.func_82601_c() && other.func_96559_d() == -face.func_96559_d()
                    && other.func_82599_e() == -face.func_82599_e()) {
                return other;
            }
        }
        return face;
    }

    // ------------------------------------------------------------------ telly jump assist

    private void assistJump(ClientContext c, boolean ground) {
        GameSettings g = c.minecraft().field_71474_y;
        boolean forward = KeyState.physical(g.field_74351_w);
        if (ground && forward) {
            KeyState.set(g.field_74314_A, true);
            this.jumpHeld = true;
        } else {
            this.releaseJump(c);
        }
    }

    private void releaseJump(ClientContext c) {
        if (this.jumpHeld) {
            KeyState.restore(c.minecraft().field_71474_y.field_74314_A);
            this.jumpHeld = false;
        }
    }
}
