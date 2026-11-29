package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.action.ActionAccess;
import dev.slinky.client.KeyState;
import dev.slinky.client.placement.PlacementFrame;
import dev.slinky.client.placement.PlacementGeometry;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.inject.Platform;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.RecoveredUiLayout;
import dev.slinky.script.ScriptCardModule;
import dev.slinky.setting.ChoiceSetting;
import dev.slinky.setting.NumberSetting;
import dev.slinky.setting.Setting;
import net.minecraft.client.settings.KeyBinding;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.BlockPos;
import net.minecraft.util.EnumFacing;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;

/**
 * Place Assist: while a block is in hand and the use key is held, finds an empty spot next to where the crosshair
 * points that touches a solid block, aims the *server-side* rotation at that face and right-clicks once the
 * crosshair really is on it. The camera is never turned (silent rotation), so the player's own aim is untouched.
 * Nothing happens while the crosshair is already on a block face: vanilla placement handles that.
 */
public final class PlaceAssistModule extends ScriptCardModule {
    private static final double REACH = 4.5;
    private static final int EVENT_TICK = 0;
    private static final int EVENT_ROTATE = 13;
    private static final int EVENT_AFTER_ENTITIES = 18;
    private static final int EVENT_UNLOAD = 26;

    private final ModuleManager modules;
    private final ChoiceSetting select;
    private final NumberSetting angle;
    private final NumberSetting radius;
    private final NumberSetting speed;

    private boolean armed;
    private int hold;
    private int supportX;
    private int supportY;
    private int supportZ;
    private EnumFacing supportFace;

    public PlaceAssistModule(ModuleManager modules) {
        super("placeassist", "Place Assist", "Places blocks next to your crosshair without turning your camera.");
        this.modules = modules;
        this.controls.add(new RecoveredUiLayout.Control("Placement", null));
        this.select = this.add(new ChoiceSetting("select", "Select blocks", 0, "Off", "Auto", "Force"));
        this.angle = this.add(new NumberSetting("angle", "Max turn", 45.0, 10.0, 90.0, 5.0));
        this.radius = this.add(new NumberSetting("radius", "Search radius", 2.0, 1.0, 3.0, 1.0));
        this.speed = this.add(new NumberSetting("speed", "Rotation speed", 90.0, 30.0, 180.0, 5.0));
        this.controls.add(new RecoveredUiLayout.Control(null, this.select));
        this.controls.add(new RecoveredUiLayout.Control(null, this.angle));
        this.controls.add(new RecoveredUiLayout.Control(null, this.radius));
        this.controls.add(new RecoveredUiLayout.Control(null, this.speed));
    }

    @Override
    public int descriptorFlags() {
        return 0;
    }

    @Override
    public String suffix(Setting<?> setting) {
        if (setting == this.angle || setting == this.speed) {
            return "°";
        }
        if (setting == this.radius) {
            return " blocks";
        }
        return "";
    }

    @Override
    public boolean listens(int type) {
        return type == EVENT_TICK || type == EVENT_ROTATE || type == EVENT_AFTER_ENTITIES || type == EVENT_UNLOAD;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == EVENT_UNLOAD) {
            this.reset();
            return;
        }
        if (e.type == EVENT_ROTATE) {
            if (this.armed || this.hold > 0) {
                e.active = true; // silent: the camera keeps the player's own view
            }
            return;
        }
        PlacementFrame frame = new PlacementFrame.Game(c, this.modules, this);
        try {
            if (e.type == EVENT_AFTER_ENTITIES) {
                this.update(c, frame);
            } else {
                this.tick(c, frame);
            }
        } catch (Throwable failure) {
            Platform.log("Place Assist failed, disabling", failure);
            this.reset();
            frame.disable();
        }
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.reset();
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.reset();
    }

    private void reset() {
        this.armed = false;
        this.hold = 0;
        this.supportFace = null;
    }

    /** Once per tick: right-click once the crosshair is on the chosen face. */
    private void tick(ClientContext c, PlacementFrame frame) {
        if (!this.armed || this.supportFace == null || !frame.ready() || !frame.heldBlock()) {
            return;
        }
        KeyBinding use = c.minecraft().field_71474_y.field_74313_G;
        if (ActionAccess.presses(use) > 0) {
            return; // vanilla already has a click queued
        }
        MovingObjectPosition hit = frame.hit();
        if (hit == null || hit.field_72313_a != MovingObjectPosition.MovingObjectType.BLOCK) {
            return;
        }
        BlockPos block = hit.func_178782_a();
        if (block.func_177958_n() == this.supportX && block.func_177956_o() == this.supportY
                && block.func_177952_p() == this.supportZ && hit.field_178784_b == this.supportFace) {
            frame.press();
        }
    }

    /** After entities, once per tick: choose the face and turn the server-side rotation toward it. */
    private void update(ClientContext c, PlacementFrame frame) {
        this.armed = false;
        if (this.hold > 0) {
            --this.hold;
        }
        if (!frame.ready() || frame.mounted() || !KeyState.physical(c.minecraft().field_71474_y.field_74313_G)) {
            return;
        }
        int sel = this.select.index();
        if (!frame.heldBlock() && sel > 0) {
            frame.select(sel == 2, false);
        }
        if (!frame.heldBlock()) {
            return;
        }
        MovingObjectPosition current = frame.hit();
        if (current != null && current.field_72313_a == MovingObjectPosition.MovingObjectType.BLOCK) {
            return; // the crosshair is already on a block: vanilla places it
        }

        Vec3 eye = frame.eye();
        float curYaw = frame.yaw() + frame.offsetYaw();
        float curPitch = frame.pitch() + frame.offsetPitch();
        Vec3 look = PlacementGeometry.direction(curYaw, curPitch);
        Vec3 aim = new Vec3(eye.field_72450_a + look.field_72450_a * REACH, eye.field_72448_b + look.field_72448_b * REACH, eye.field_72449_c + look.field_72449_c * REACH);
        int r = (int) this.radius.floatValue();
        int bx = (int) Math.floor(aim.field_72450_a);
        int by = (int) Math.floor(aim.field_72448_b);
        int bz = (int) Math.floor(aim.field_72449_c);
        AxisAlignedBB self = frame.box();
        double maxTurn = this.angle.floatValue();

        double bestScore = Double.MAX_VALUE;
        int sx0 = 0;
        int sy0 = 0;
        int sz0 = 0;
        EnumFacing bestFace = null;
        float bestYaw = 0.0f;
        float bestPitch = 0.0f;
        for (int dx = -r; dx <= r; ++dx) {
            for (int dy = -r; dy <= r; ++dy) {
                for (int dz = -r; dz <= r; ++dz) {
                    int px = bx + dx;
                    int py = by + dy;
                    int pz = bz + dz;
                    if (!ScaffoldModule.contains(ScaffoldModule.REPLACEABLE, frame.block(px, py, pz))) {
                        continue;
                    }
                    if (new AxisAlignedBB(px, py, pz, px + 1.0, py + 1.0, pz + 1.0).func_72326_a(self)) {
                        continue; // the block would be inside the player
                    }
                    double gap = Math.sqrt(sq(px + 0.5 - aim.field_72450_a) + sq(py + 0.5 - aim.field_72448_b) + sq(pz + 0.5 - aim.field_72449_c));
                    for (EnumFacing side : EnumFacing.values()) {
                        int sx = px + side.func_82601_c();
                        int sy = py + side.func_96559_d();
                        int sz = pz + side.func_82599_e();
                        int id = frame.block(sx, sy, sz);
                        if (ScaffoldModule.contains(ScaffoldModule.REPLACEABLE, id) || ScaffoldModule.contains(ScaffoldModule.NOT_SUPPORT, id)) {
                            continue;
                        }
                        EnumFacing face = ScaffoldModule.opposite(side);
                        Vec3 point = new Vec3(sx + 0.5 + 0.5 * face.func_82601_c(), sy + 0.5 + 0.5 * face.func_96559_d(), sz + 0.5 + 0.5 * face.func_82599_e());
                        if (RotationMath.distance(eye, point) > REACH || !this.visible(frame, eye, point, sx, sy, sz, face)) {
                            continue;
                        }
                        float[] aimAt = RotationMath.angles(eye, point);
                        float pitch = RotationMath.clamp(-90.0f, 90.0f, aimAt[1]);
                        double turn = Math.abs(RotationMath.wrap(aimAt[0] - curYaw)) + Math.abs(pitch - curPitch);
                        if (turn > maxTurn) {
                            continue;
                        }
                        double score = turn + 8.0 * gap;
                        if (score < bestScore) {
                            bestScore = score;
                            sx0 = sx;
                            sy0 = sy;
                            sz0 = sz;
                            bestFace = face;
                            bestYaw = aimAt[0];
                            bestPitch = pitch;
                        }
                    }
                }
            }
        }
        if (bestFace == null || !frame.claim(900)) {
            return;
        }
        float step = this.speed.floatValue();
        frame.publish(RotationMath.clamp(-step, step, RotationMath.wrap(bestYaw - curYaw)), RotationMath.clamp(-step, step, bestPitch - curPitch));
        this.supportX = sx0;
        this.supportY = sy0;
        this.supportZ = sz0;
        this.supportFace = bestFace;
        this.armed = true;
        this.hold = 3;
    }

    private static double sq(double v) {
        return v * v;
    }

    /** True when a ray from the eye to the face point lands on that face of that block. */
    private boolean visible(PlacementFrame frame, Vec3 eye, Vec3 point, int sx, int sy, int sz, EnumFacing face) {
        Vec3 inside = new Vec3(point.field_72450_a - 0.1 * face.func_82601_c(), point.field_72448_b - 0.1 * face.func_96559_d(), point.field_72449_c - 0.1 * face.func_82599_e());
        MovingObjectPosition ray = frame.ray(eye, inside);
        if (ray == null || ray.field_72313_a != MovingObjectPosition.MovingObjectType.BLOCK) {
            return false;
        }
        BlockPos hit = ray.func_178782_a();
        return hit.func_177958_n() == sx && hit.func_177956_o() == sy && hit.func_177952_p() == sz && ray.field_178784_b == face;
    }
}
