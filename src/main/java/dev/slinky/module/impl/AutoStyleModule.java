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
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;

/**
 * Auto Style: while you are comboing an enemy, right after a hit lands, plays a smooth flick (left/right, up/down, 180
 * or a full 360) with the real camera and finishes with the crosshair on that enemy. The flick is decided once per tick (event 18) and played per
 * rendered frame (event 1) along {@link FlickPath}; a short closed-loop phase at the end removes any leftover error
 * (mouse movement during the flick, quantisation) so the aim always ends on the target.
 */
public final class AutoStyleModule extends ScriptCardModule {
    private static final int EVENT_FRAME = 1;
    private static final int EVENT_AFTER_ATTACK = 15;
    private static final int EVENT_AFTER_ENTITIES = 18;
    private static final int EVENT_UNLOAD = 26;
    private static final int STYLE_SIDE = 0;
    private static final int STYLE_VERTICAL = 1;
    private static final int STYLE_HALF = 2;
    private static final int STYLE_SPIN = 3;

    private final NumberSetting hits;
    private final NumberSetting cooldown;
    private final NumberSetting chance;
    private final NumberSetting speed;
    private final BooleanSetting side;
    private final BooleanSetting vertical;
    private final BooleanSetting half;
    private final BooleanSetting spin;

    private int cooldownTicks;
    private int comboHits;
    private int ticksSinceLanded;
    private int previousHurt;
    private EntityPlayer pending;
    private int pendingBaseline;
    private int pendingTicks;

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
        this.hits = this.add(new NumberSetting("hits", "Combo hits", 2.0, 1.0, 6.0, 1.0));
        this.cooldown = this.add(new NumberSetting("cooldown", "Cooldown", 60.0, 10.0, 200.0, 5.0));
        this.chance = this.add(new NumberSetting("chance", "Chance", 100.0, 10.0, 100.0, 5.0));
        this.controls.add(new RecoveredUiLayout.Control(null, this.hits));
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
        if (setting == this.hits) {
            return " hits";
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
        return type == EVENT_FRAME || type == EVENT_AFTER_ATTACK || type == EVENT_AFTER_ENTITIES || type == EVENT_UNLOAD;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == EVENT_UNLOAD) {
            this.reset();
        } else if (e.type == EVENT_AFTER_ATTACK) {
            this.noteAttack(c, e);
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
        this.comboHits = 0;
        this.ticksSinceLanded = 0;
        this.previousHurt = 0;
        this.pending = null;
        this.pendingTicks = 0;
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

    /** After a left click: remember the enemy under the crosshair so the next ticks can confirm the hit landed. */
    private void noteAttack(ClientContext c, SemanticEvent e) {
        if (!e.active || c.player() == null) {
            return;
        }
        MovingObjectPosition hit = c.minecraft().field_71476_x;
        if (hit == null || hit.field_72313_a != MovingObjectPosition.MovingObjectType.ENTITY || !(hit.field_72308_g instanceof EntityPlayer)) {
            return;
        }
        EntityPlayer victim = (EntityPlayer) hit.field_72308_g;
        if (victim != c.player() && RelationshipService.hostile(victim) && this.pending != victim) {
            this.pending = victim;
            this.pendingBaseline = victim.field_70737_aN;
            this.pendingTicks = 0;
        }
    }

    /**
     * Once per tick: a rise in the victim's hurt time is a landed hit, a rise in ours ends the combo, 1.5 s without a
     * landed hit ends it too. The flick starts on the tick a hit is confirmed once the combo is long enough.
     */
    private void watch(ClientContext c) {
        if (this.cooldownTicks > 0) {
            --this.cooldownTicks;
        }
        if (!c.inputReady()) {
            this.pending = null;
            this.comboHits = 0;
            return;
        }
        int hurt = c.player().field_70737_aN;
        boolean gotHit = hurt > this.previousHurt;
        this.previousHurt = hurt;
        if (this.comboHits > 0 && ++this.ticksSinceLanded > 30) {
            this.comboHits = 0;
        }
        if (gotHit) {
            this.comboHits = 0;
            this.pending = null;
            return;
        }
        if (this.pending == null) {
            return;
        }
        EntityPlayer landed = this.pending;
        if (landed.field_70128_L) {
            this.pending = null;
        } else if (landed.field_70737_aN > this.pendingBaseline) {
            this.pending = null;
            ++this.comboHits;
            this.ticksSinceLanded = 0;
            if (this.target == null && this.cooldownTicks == 0 && this.comboHits >= this.hits.intValue()) {
                RecoveredRandom r = RecoveredRandom.SHARED;
                if (r.chance(this.chance.floatValue() / 100.0f)) {
                    this.begin(c, landed, r);
                } else {
                    this.cooldownTicks = 20; // asked once, do not re-roll on every hit
                }
            }
        } else if (++this.pendingTicks > 10) {
            this.pending = null;
        }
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
