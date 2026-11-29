package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.RelationshipService;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.client.rotation.RotationService;
import dev.slinky.module.RecoveredUiLayout;
import dev.slinky.script.ScriptCardModule;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.NumberSetting;
import dev.slinky.setting.Setting;
import java.util.HashMap;
import java.util.Map;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.util.Vec3;

/**
 * Auto Style: when an enemy closes in, plays a smooth flick (left/right, up/down, 180 or a full 360) with the real
 * camera and finishes with the crosshair on that enemy. The flick is decided once per tick (event 18) and played per
 * rendered frame (event 1) along {@link FlickPath}; a short closed-loop phase at the end removes any leftover error
 * (mouse movement during the flick, quantisation) so the aim always ends on the target.
 */
public final class AutoStyleModule extends ScriptCardModule {
    private static final int EVENT_FRAME = 1;
    private static final int EVENT_AFTER_ENTITIES = 18;
    private static final int EVENT_UNLOAD = 26;
    private static final int STYLE_SIDE = 0;
    private static final int STYLE_VERTICAL = 1;
    private static final int STYLE_HALF = 2;
    private static final int STYLE_SPIN = 3;

    private final NumberSetting range;
    private final NumberSetting cooldown;
    private final NumberSetting chance;
    private final NumberSetting speed;
    private final BooleanSetting side;
    private final BooleanSetting vertical;
    private final BooleanSetting half;
    private final BooleanSetting spin;

    private final Map<Integer, Double> lastDistance = new HashMap<Integer, Double>();
    private final Map<Integer, Integer> closing = new HashMap<Integer, Integer>();
    private int cooldownTicks;

    private EntityPlayer target;
    private FlickPath path;
    private float elapsed;
    private float appliedYaw;
    private float appliedPitch;
    private float startTargetYaw;
    private float startTargetPitch;
    private float lockTime;
    private boolean locking;

    public AutoStyleModule() {
        super("autostyle", "Auto Style", "Flicks, 180s and 360s onto enemies that run at you.");
        this.controls.add(new RecoveredUiLayout.Control("Trigger", null));
        this.range = this.add(new NumberSetting("range", "Trigger range", 7.0, 3.0, 12.0, 0.5));
        this.cooldown = this.add(new NumberSetting("cooldown", "Cooldown", 60.0, 10.0, 200.0, 5.0));
        this.chance = this.add(new NumberSetting("chance", "Chance", 100.0, 10.0, 100.0, 5.0));
        this.controls.add(new RecoveredUiLayout.Control(null, this.range));
        this.controls.add(new RecoveredUiLayout.Control(null, this.cooldown));
        this.controls.add(new RecoveredUiLayout.Control(null, this.chance));
        this.controls.add(new RecoveredUiLayout.Control("Flicks", null));
        this.side = this.add(new BooleanSetting("side", "Left / right flick", true));
        this.vertical = this.add(new BooleanSetting("vertical", "Up / down flick", true));
        this.half = this.add(new BooleanSetting("half", "180 flick", true));
        this.spin = this.add(new BooleanSetting("spin", "360 spin", true));
        this.speed = this.add(new NumberSetting("speed", "Flick speed", 1.0, 0.5, 2.0, 0.1));
        this.controls.add(new RecoveredUiLayout.Control(null, this.side));
        this.controls.add(new RecoveredUiLayout.Control(null, this.vertical));
        this.controls.add(new RecoveredUiLayout.Control(null, this.half));
        this.controls.add(new RecoveredUiLayout.Control(null, this.spin));
        this.controls.add(new RecoveredUiLayout.Control(null, this.speed));
    }

    @Override
    public int descriptorFlags() {
        return 0;
    }

    @Override
    public String suffix(Setting<?> setting) {
        if (setting == this.range) {
            return " blocks";
        }
        if (setting == this.cooldown) {
            return " ticks";
        }
        if (setting == this.chance) {
            return "%";
        }
        if (setting == this.speed) {
            return "x";
        }
        return "";
    }

    @Override
    public boolean listens(int type) {
        return type == EVENT_FRAME || type == EVENT_AFTER_ENTITIES || type == EVENT_UNLOAD;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == EVENT_UNLOAD) {
            this.reset();
        } else if (e.type == EVENT_AFTER_ENTITIES) {
            this.watch(c);
        } else if (this.target != null) {
            this.play(c, e);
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
        this.target = null;
        this.path = null;
        this.locking = false;
        this.cooldownTicks = 0;
        this.lastDistance.clear();
        this.closing.clear();
    }

    private static Vec3 aimPoint(EntityPlayer p, float partial) {
        double x = p.field_70169_q + (p.field_70165_t - p.field_70169_q) * partial;
        double y = p.field_70167_r + (p.field_70163_u - p.field_70167_r) * partial;
        double z = p.field_70166_s + (p.field_70161_v - p.field_70166_s) * partial;
        return new Vec3(x, y + p.func_70047_e() - 0.2, z);
    }

    private static Vec3 eye(ClientContext c, float partial) {
        EntityPlayer p = c.player();
        double x = p.field_70169_q + (p.field_70165_t - p.field_70169_q) * partial;
        double y = p.field_70167_r + (p.field_70163_u - p.field_70167_r) * partial;
        double z = p.field_70166_s + (p.field_70161_v - p.field_70166_s) * partial;
        return new Vec3(x, y + p.func_70047_e(), z);
    }

    /** Once per tick: spot an enemy that keeps getting closer and start a flick when allowed. */
    private void watch(ClientContext c) {
        if (this.cooldownTicks > 0) {
            --this.cooldownTicks;
        }
        if (!c.inputReady() || this.target != null) {
            return;
        }
        EntityPlayer self = c.player();
        double limit = this.range.doubleValue();
        EntityPlayer pick = null;
        double pickDistance = Double.MAX_VALUE;
        Map<Integer, Double> now = new HashMap<Integer, Double>();
        for (Object o : c.world().field_73010_i) {
            EntityPlayer other = (EntityPlayer) o;
            if (other == self || other.field_70128_L || other.func_70608_bn() || other.func_110143_aJ() <= 0.0f || !RelationshipService.hostile(other)) {
                continue;
            }
            double dx = other.field_70165_t - self.field_70165_t;
            double dy = other.field_70163_u - self.field_70163_u;
            double dz = other.field_70161_v - self.field_70161_v;
            double distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (distance > limit) {
                continue;
            }
            int id = other.func_145782_y();
            now.put(id, distance);
            Double before = this.lastDistance.get(id);
            Integer streak = this.closing.get(id);
            int ticks = before != null && distance < before - 0.04 ? (streak == null ? 0 : streak) + 1 : 0;
            this.closing.put(id, ticks);
            if (ticks >= 2 && distance < pickDistance) {
                pick = other;
                pickDistance = distance;
            }
        }
        this.lastDistance.clear();
        this.lastDistance.putAll(now);
        this.closing.keySet().retainAll(now.keySet());
        if (pick == null || this.cooldownTicks > 0) {
            return;
        }
        RecoveredRandom r = RecoveredRandom.SHARED;
        if (!r.chance(this.chance.floatValue() / 100.0f)) {
            this.cooldownTicks = 20; // asked once, do not re-roll every tick
            return;
        }
        this.begin(c, pick, r);
    }

    private void begin(ClientContext c, EntityPlayer enemy, RecoveredRandom r) {
        int[] styles = new int[4];
        int count = 0;
        if (this.side.isEnabled()) {
            styles[count++] = STYLE_SIDE;
        }
        if (this.vertical.isEnabled()) {
            styles[count++] = STYLE_VERTICAL;
        }
        if (this.half.isEnabled()) {
            styles[count++] = STYLE_HALF;
        }
        if (this.spin.isEnabled()) {
            styles[count++] = STYLE_SPIN;
        }
        if (count == 0) {
            return;
        }
        int style = styles[Math.min(count - 1, (int) (r.interval(0.0f, 1.0f) * count))];
        float sign = r.interval(0.0f, 1.0f) < 0.5f ? -1.0f : 1.0f;
        float[] aim = RotationMath.angles(eye(c, 1.0f), aimPoint(enemy, 1.0f));
        float curYaw = c.player().field_70177_z + RotationService.pendingYaw();
        float curPitch = c.player().field_70125_A + RotationService.pendingPitch();
        float travelYaw = RotationMath.wrap(aim[0] - curYaw);
        float travelPitch = aim[1] - curPitch;
        float ampYaw = 0.0f;
        float ampPitch = 0.0f;
        switch (style) {
            case STYLE_SIDE:
                ampYaw = sign * r.interval(70.0f, 110.0f);
                break;
            case STYLE_VERTICAL:
                // flick toward the side with more room before the pitch limit
                ampPitch = (curPitch > 0.0f ? -1.0f : 1.0f) * r.interval(30.0f, 50.0f);
                break;
            case STYLE_HALF:
                ampYaw = sign * 180.0f;
                break;
            default:
                travelYaw += sign * 360.0f;
                break;
        }
        float seconds = FlickPath.durationFor(FlickPath.length(travelYaw, travelPitch, ampYaw, ampPitch), this.speed.floatValue()) * r.interval(0.9f, 1.1f);
        this.path = new FlickPath(travelYaw, travelPitch, ampYaw, ampPitch, seconds);
        this.target = enemy;
        this.elapsed = 0.0f;
        this.appliedYaw = 0.0f;
        this.appliedPitch = 0.0f;
        this.startTargetYaw = aim[0];
        this.startTargetPitch = aim[1];
        this.locking = false;
        this.lockTime = 0.0f;
    }

    private void finish(int extraCooldown) {
        this.target = null;
        this.path = null;
        this.locking = false;
        this.cooldownTicks = this.cooldown.intValue() + extraCooldown;
    }

    /** Once per rendered frame: advance the flick, then lock onto the enemy. */
    private void play(ClientContext c, SemanticEvent e) {
        if (!c.inputReady() || this.target.field_70128_L || this.target.func_110143_aJ() <= 0.0f || !RotationService.claim(500)) {
            this.finish(0);
            return;
        }
        float partial = e.timerRenderPartialTicks;
        float[] live = RotationMath.angles(eye(c, partial), aimPoint(this.target, partial));
        float dt = (float) Math.min(e.elapsedSeconds, 0.05);
        if (!this.locking) {
            this.elapsed += dt;
            float s = Math.min(1.0f, this.elapsed / this.path.duration);
            float driftYaw = RotationMath.wrap(live[0] - this.startTargetYaw);
            float driftPitch = live[1] - this.startTargetPitch;
            float yaw = this.path.yaw(s, driftYaw);
            float pitch = this.path.pitch(s, driftPitch);
            RotationService.add(yaw - this.appliedYaw, pitch - this.appliedPitch);
            this.appliedYaw = yaw;
            this.appliedPitch = pitch;
            if (s >= 1.0f) {
                this.locking = true;
                this.lockTime = 0.0f;
            }
            return;
        }
        // Closed loop: whatever is left between the crosshair and the enemy is removed, quickly but smoothly.
        float curYaw = c.player().field_70177_z + RotationService.pendingYaw();
        float curPitch = c.player().field_70125_A + RotationService.pendingPitch();
        float errYaw = RotationMath.wrap(live[0] - curYaw);
        float errPitch = live[1] - curPitch;
        this.lockTime += dt;
        float k = Math.min(1.0f, dt * 18.0f);
        RotationService.add(errYaw * k, errPitch * k);
        if (this.lockTime > 0.18f || (Math.abs(errYaw) < 0.25f && Math.abs(errPitch) < 0.25f)) {
            this.finish((int) RecoveredRandom.SHARED.interval(0.0f, 10.0f));
        }
    }
}
