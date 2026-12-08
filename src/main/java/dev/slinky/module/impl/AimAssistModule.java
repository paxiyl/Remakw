package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.RelationshipService;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.client.rotation.AimNoise;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.client.rotation.RotationService;
import dev.slinky.inject.ReflectionHelper;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.impl.WeaponsModule;
import java.lang.reflect.Field;
import net.minecraft.client.entity.EntityOtherPlayerMP;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;
import org.lwjgl.input.Mouse;

public strictfp final class AimAssistModule
extends EvidenceModule {
    private final WeaponsModule weapons;
    private final RecoveredRandom random;
    private final RecoveredRandom.Smooth pitchDamping = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Smooth pitchNoise = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Smooth horizontalFactor = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Smooth verticalFactor = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Smooth speedFactor = new RecoveredRandom.Smooth();
    private EntityPlayer target;
    private boolean targetActive;
    private boolean silent;
    private Vec3 previousAim;
    private Vec3 currentAim = this.previousAim = new Vec3(0.0, 0.0, 0.0);
    private int graceTicks;
    private long tieCounter;
    private int comboHits;
    private int previousHurtTime;
    private EntityLivingBase pendingHitTarget;
    private int pendingHitBaseline;
    private int pendingHitTicks;
    private final HumanTracker human = new HumanTracker(RecoveredRandom.SHARED);
    private int ticksSinceLanded;
    private final java.util.HashMap<Integer, Scan> scanners = new java.util.HashMap<Integer, Scan>();
    private int scanTick;

    public AimAssistModule(WeaponsModule weapons) {
        this(weapons, RecoveredRandom.SHARED);
    }

    public AimAssistModule(WeaponsModule weapons, RecoveredRandom random) {
        super("aimassist", "Aim Assist", ModuleCategory.COMBAT);
        this.weapons = weapons;
        this.random = random;
        this.reorderSettings("mode", "lock_on_vertical", "silent_move_correct", "silent_ignore_manual_aim", "hor_speed", "ver_speed", "predict", "aim_randomization", "hor_hitbox_correct", "ver_hitbox_correct", "occlusion_aim", "peek_hold", "mode_target", "sort_by", "allow_exceed_fov", "range", "fov", "require_sprint", "require_mouse_pressed", "combo_aim", "combo_threshold", "require_mouse_moved", "disable_on_block_break", "require_weapon", "ignore_invis", "require_line_of_sight");
    }

    @Override
    public boolean settingVisible(String key) {
        int mode = this.choice("mode");
        if (key.equals("lock_on_vertical")) {
            return mode == 2;
        }
        if (key.equals("hor_speed") || key.equals("ver_speed")) {
            return mode != 2;
        }
        if (key.equals("silent_move_correct") || key.equals("silent_ignore_manual_aim")) {
            return mode == 3;
        }
        if (key.equals("require_sprint")) {
            return mode != 3;
        }
        if (key.equals("peek_hold")) {
            return this.flag("occlusion_aim");
        }
        if (key.equals("combo_threshold")) {
            return this.flag("combo_aim");
        }
        if (key.equals("sort_by")) {
            return this.choice("mode_target") == 1;
        }
        return key.equals("allow_exceed_fov") ? this.choice("mode_target") == 0 : true;
    }

    @Override
    public boolean listens(int type) {
        return type == 1 || type == 13 || type == 15 || type == 18;
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        if (event.type == 13) {
            if (this.silent) {
                event.active = true;
                if (this.flag("silent_move_correct")) {
                    event.remapMovement = true;
                }
            }
        } else if (event.type == 15) {
            this.noteAttack(context, event);
        } else if (event.type == 18) {
            this.updateCombo(context);
            this.updateTarget(context);
        } else if (event.type == 1) {
            this.rotate(context, event);
        }
    }

    private boolean focused(ClientContext context) {
        return context.ready() && context.minecraft().field_71415_G && context.minecraft().field_71462_r == null;
    }

    private void clearCombo() {
        this.comboHits = 0;
        this.ticksSinceLanded = 0;
        this.pendingHitTarget = null;
        this.pendingHitTicks = 0;
    }

    /** True while the player is in a combo: "Mouse pressed" is waived until the player is hit back. */
    public boolean comboActive() {
        return this.flag("combo_aim") && this.comboHits >= Math.max(1, (int)this.number("combo_threshold"));
    }

    /** After a left click: remember the entity under the crosshair so the next ticks can confirm the hit landed. */
    private void noteAttack(ClientContext context, SemanticEvent event) {
        if (!event.active || !this.flag("combo_aim") || context.player() == null) {
            return;
        }
        MovingObjectPosition hit = context.minecraft().field_71476_x;
        if (hit == null || hit.field_72313_a != MovingObjectPosition.MovingObjectType.ENTITY || !(hit.field_72308_g instanceof EntityLivingBase)) {
            return;
        }
        EntityLivingBase victim = (EntityLivingBase)hit.field_72308_g;
        // Keep the first baseline for repeated clicks on one target so a hurt-time rise is not overwritten.
        if (this.pendingHitTarget != victim) {
            this.pendingHitTarget = victim;
            this.pendingHitBaseline = victim.field_70737_aN;
            this.pendingHitTicks = 0;
        }
    }

    /** Once per tick: a rise in the victim's hurt time counts a hit, a rise in ours ends the combo. */
    private void updateCombo(ClientContext context) {
        if (!this.flag("combo_aim") || context.player() == null) {
            this.clearCombo();
            this.previousHurtTime = 0;
            return;
        }
        int hurt = context.player().field_70737_aN;
        boolean gotHit = hurt > this.previousHurtTime;
        this.previousHurtTime = hurt;
        if (this.comboHits > 0 && ++this.ticksSinceLanded > 30) {
            this.clearCombo(); // 1.5 s without landing a hit ends the combo, the mouse condition applies again
        }
        if (gotHit) {
            this.clearCombo();
        } else if (this.pendingHitTarget != null) {
            if (this.pendingHitTarget.field_70128_L || this.pendingHitTarget.field_70737_aN > this.pendingHitBaseline) {
                if (!this.pendingHitTarget.field_70128_L) {
                    ++this.comboHits;
                    this.ticksSinceLanded = 0;
                }
                this.pendingHitTarget = null;
                this.pendingHitTicks = 0;
            } else if (++this.pendingHitTicks > 10) {
                this.pendingHitTarget = null;
                this.pendingHitTicks = 0;
            }
        }
    }

    private void clearTarget() {
        this.scanners.clear();
        this.human.reset();
        this.target = null;
        this.targetActive = false;
    }

    @Override
    protected void onDisable(ClientContext context) {
        this.clearTarget();
        this.clearCombo();
    }

    @Override
    public void onWorldUnload(ClientContext context) {
        this.clearTarget();
        this.clearCombo();
        this.scanners.clear();
        this.silent = false;
        this.graceTicks = 0;
    }

    public EntityPlayer currentTarget() {
        return this.target;
    }

    public boolean targetActive() {
        return this.targetActive;
    }

    private boolean consider(ClientContext context, EntityPlayer candidate, Vec3 eye, float viewYaw, boolean locked, Score best, Candidate result) {
        block17: {
            Vec3 point;
            boolean enabled;
            block19: {
                float angle;
                block18: {
                    float health;
                    if (candidate.field_70128_L || candidate.func_70608_bn()) {
                        return false;
                    }
                    if (this.flag("ignore_invis") && candidate.func_98034_c((EntityPlayer)context.player())) {
                        return false;
                    }
                    if ((RelationshipService.flags((Entity)candidate) & 7) != 0) {
                        return false;
                    }
                    Vec3 position = new Vec3(candidate.field_70165_t, candidate.field_70163_u, candidate.field_70161_v);
                    float prediction = this.number("predict");
                    if (prediction > 0.0f && candidate instanceof EntityOtherPlayerMP) {
                        position = RotationMath.interpolate(position, ServerPosition.read((EntityOtherPlayerMP)candidate), prediction);
                    }
                    AxisAlignedBB box = candidate.func_174813_aQ().func_72314_b(0.1, 0.1, 0.1);
                    Vec3 nearest = new Vec3(RotationMath.clamp(box.field_72340_a, box.field_72336_d, eye.field_72450_a), RotationMath.clamp(box.field_72338_b, box.field_72337_e, eye.field_72448_b), RotationMath.clamp(box.field_72339_c, box.field_72334_f, eye.field_72449_c));
                    double distance = RotationMath.distance(eye, nearest);
                    boolean bl = enabled = !((double)((float)this.range((String)"range").lower) > distance);
                    if (distance > best.distance) {
                        return false;
                    }
                    point = AimAssistModule.aimPoint(eye, position, nearest, distance, this.number("hor_hitbox_correct"), this.number("ver_hitbox_correct"), this.number("aim_randomization"));
                    angle = RotationMath.abs(RotationMath.wrap(RotationMath.angles(eye, point)[0] - viewYaw));
                    if (angle > best.angle) {
                        if (!locked) {
                            return false;
                        }
                        enabled = this.flag("allow_exceed_fov");
                    }
                    if (Float.isNaN(health = candidate.func_110143_aJ())) {
                        health = 20.0f;
                    }
                    if (health > best.health || candidate.field_70737_aN > best.hurtTime) break block17;
                    if (this.flag("occlusion_aim")) {
                        Vec3 seen = this.visiblePoint(context, candidate, position, eye, nearest, distance);
                        if (seen != null) {
                            point = seen;
                        } else if (this.flag("require_line_of_sight")) {
                            return false;
                        }
                    } else if (this.flag("require_line_of_sight") && AimAssistModule.blocked(context, eye, point)) {
                        return false;
                    }
                    if (this.choice("mode_target") == 0) break block18;
                    switch (this.choice("sort_by")) {
                        case 0: {
                            best.distance = distance;
                            break block19;
                        }
                        case 1: {
                            best.health = health;
                            break block19;
                        }
                        case 2: {
                            int hash = RotationMath.tieHash(candidate.func_145782_y(), this.tieCounter++);
                            if (candidate.field_70737_aN == best.hurtTime && Integer.compareUnsigned(hash, best.tieBreak) < 0) {
                                return false;
                            }
                            best.hurtTime = candidate.field_70737_aN;
                            best.tieBreak = hash;
                            break block19;
                        }
                        case 3: {
                            best.angle = angle;
                            break block19;
                        }
                        default: {
                            throw new IllegalStateException("target sort");
                        }
                    }
                }
                best.angle = angle;
            }
            result.point = point;
            result.enabled = enabled;
            if (locked) {
                this.targetActive = enabled;
            }
            return true;
        }
        return false;
    }

    private void updateTarget(ClientContext context) {
        RotationService.clearManual();
        ++this.scanTick;
        if ((this.scanTick & 63) == 0) {
            java.util.Iterator<Scan> it = this.scanners.values().iterator();
            while (it.hasNext()) {
                if (this.scanTick - it.next().lastTick > 40) {
                    it.remove();
                }
            }
        }
        if (!this.focused(context)) {
            this.clearTarget();
        } else if (this.flag("require_sprint") && this.choice("mode") != 3 && !context.player().func_70051_ag()) {
            this.targetActive = false;
        } else {
            int keyCode = context.minecraft().field_71474_y.field_74312_F.func_151463_i();
            boolean attack = Mouse.isButtonDown((int)(keyCode == -99 ? 1 : 0));
            if (this.flag("require_mouse_pressed") && !this.comboActive()) {
                if (!attack) {
                    this.graceTicks = (this.random.chance(0.5f) ? 1 : 0) + 1;
                    this.clearTarget();
                    return;
                }
                if (this.graceTicks != 0 && this.choice("mode") < 2) {
                    --this.graceTicks;
                    this.clearTarget();
                    return;
                }
            }
            MovingObjectPosition hit = context.minecraft().field_71476_x;
            if (this.flag("disable_on_block_break") && attack && hit != null && hit.field_72313_a == MovingObjectPosition.MovingObjectType.BLOCK) {
                this.targetActive = false;
            } else if (this.flag("require_weapon") && !this.weapons.isWeapon((EntityPlayer)context.player())) {
                this.clearTarget();
            } else {
                Vec3 eye = new Vec3(context.player().field_70165_t, context.player().field_70163_u + 1.62, context.player().field_70161_v);
                float viewYaw = RotationService.storedRotationValid() ? RotationService.storedYaw() : context.player().field_70177_z;
                Score best = new Score((float)this.range((String)"range").upper, (float)this.range((String)"fov").upper);
                Candidate selected = new Candidate();
                if (this.choice("mode_target") == 0 && this.target != null) {
                    if (this.consider(context, this.target, eye, viewYaw, true, best, selected)) {
                        this.previousAim = this.currentAim;
                        this.currentAim = selected.point;
                        return;
                    }
                    this.clearTarget();
                }
                EntityPlayer chosen = null;
                for (int i = 0; i < context.world().field_73010_i.size(); ++i) {
                    Candidate result;
                    EntityPlayer candidate = (EntityPlayer)context.world().field_73010_i.get(i);
                    if (candidate == context.player() || !this.consider(context, candidate, eye, viewYaw, false, best, result = new Candidate())) continue;
                    chosen = candidate;
                    selected = result;
                }
                if (chosen == null) {
                    this.clearTarget();
                } else {
                    this.previousAim = this.target == chosen ? this.currentAim : selected.point;
                    this.currentAim = selected.point;
                    this.targetActive = selected.enabled;
                    this.target = chosen;
                }
            }
        }
    }

    /** One line of sight test: only a solid block in the way counts (a MISS result from a pass through a liquid or plant does not). */
    private static boolean blocked(ClientContext context, Vec3 from, Vec3 to) {
        MovingObjectPosition ray = context.world().func_147447_a(from, to, false, true, false);
        return ray != null && ray.field_72313_a == MovingObjectPosition.MovingObjectType.BLOCK;
    }

    /**
     * Multipoint with occlusion: the point of the target's body that can actually be seen, so a player standing half behind
     * a block, a corner or a fence is aimed at through the part that sticks out. Null when no part of the body is in view
     * and the hold time is over.
     */
    private Vec3 visiblePoint(final ClientContext context, EntityPlayer candidate, Vec3 position, Vec3 eye, Vec3 nearest, double distance) {
        Scan scan = this.scanners.get(candidate.func_145782_y());
        if (scan == null) {
            scan = new Scan();
            this.scanners.put(candidate.func_145782_y(), scan);
        }
        scan.lastTick = this.scanTick;
        AxisAlignedBB bb = candidate.func_174813_aQ();
        double shiftX = position.field_72450_a - candidate.field_70165_t;
        double shiftY = position.field_72448_b - candidate.field_70163_u;
        double shiftZ = position.field_72449_c - candidate.field_70161_v;
        double[] box = new double[]{bb.field_72340_a + shiftX, bb.field_72338_b + shiftY, bb.field_72339_c + shiftZ, bb.field_72336_d + shiftX, bb.field_72337_e + shiftY, bb.field_72334_f + shiftZ};
        // where the aim would go with the whole body in view (no looseness): the anchor the visible part is measured against
        Vec3 anchor = AimAssistModule.aimPoint(eye, position, nearest, distance, this.number("hor_hitbox_correct"), this.number("ver_hitbox_correct"), 0.0f);
        float crossYaw = RotationService.storedRotationValid() ? RotationService.storedYaw() : context.player().field_70177_z;
        float crossPitch = RotationService.storedRotationValid() ? RotationService.storedPitch() : context.player().field_70125_A;
        float looseness = this.number("aim_randomization");
        float seed = (candidate.func_145782_y() & 1023) * 7.31f + this.scanTick * 0.05f * 0.7f;
        double jitterU = AimNoise.sample(seed) * 2.0f * looseness;
        double jitterV = AimNoise.sample(seed + 5000.0f) * 2.0f * looseness;
        boolean found = scan.scanner.scan(new double[]{eye.field_72450_a, eye.field_72448_b, eye.field_72449_c}, box, anchor.field_72450_a, anchor.field_72448_b, anchor.field_72449_c, crossYaw, crossPitch, jitterU, jitterV, 0.5, (int)this.number("peek_hold"), new MultiPointScanner.Sight(){

            @Override
            public boolean clear(double ex, double ey, double ez, double x, double y, double z) {
                return !AimAssistModule.blocked(context, new Vec3(ex, ey, ez), new Vec3(x, y, z));
            }
        });
        return found ? new Vec3(scan.scanner.x, scan.scanner.y, scan.scanner.z) : null;
    }

    private static final class Scan {
        final MultiPointScanner scanner = new MultiPointScanner();
        int lastTick;
    }

    public static Vec3 aimPoint(Vec3 localEye, Vec3 predicted, Vec3 nearest, double distance, float horizontal, float vertical, float randomization) {
        Vec3 targetEye = new Vec3(predicted.field_72450_a, predicted.field_72448_b + 1.62, predicted.field_72449_c);
        double x = targetEye.field_72450_a;
        double z = targetEye.field_72449_c;
        if (horizontal > 0.0f) {
            float fraction = distance < 3.5 ? (float)((double)horizontal * (distance / 3.5)) : horizontal;
            Vec3 point = RotationMath.interpolate(targetEye, nearest, fraction);
            x = point.field_72450_a;
            z = point.field_72449_c;
        }
        double y = targetEye.field_72448_b + (nearest.field_72448_b - targetEye.field_72448_b) * (double)vertical;
        double sum = localEye.field_72450_a + localEye.field_72448_b;
        sum += localEye.field_72449_c;
        sum += x;
        sum += y;
        float input = (float)((sum += z) * 0.1);
        float noiseX = AimNoise.sample(input);
        float noiseY = AimNoise.sample(10000.0f + input);
        double halfX = (double)noiseX * 0.5;
        double halfY = (double)noiseY * 0.5;
        float noiseZ = AimNoise.sample(20000.0f + input);
        double halfZ = (double)noiseZ * 0.5;
        float randomScale = randomization;
        if (distance < 3.5) {
            randomScale = (float)((double)randomization * (distance / 3.5 * 0.9 + 0.1));
        }
        double scale = randomScale;
        return new Vec3(x + scale * halfX, y + scale * halfY, z + scale * halfZ);
    }

    private void rotate(ClientContext context, SemanticEvent event) {
        if (this.focused(context)) {
            float currentYaw = context.player().field_70177_z + RotationService.pendingYaw();
            float currentPitch = context.player().field_70125_A + RotationService.pendingPitch();
            if (!this.targetActive) {
                this.human.reset();
                if (this.silent) {
                    if (RotationService.storedRotationValid() && RotationService.claim(100)) {
                        float pitch;
                        float yaw = RotationMath.wrap(RotationService.storedYaw() - currentYaw);
                        if (RotationMath.magnitude(yaw, pitch = RotationService.storedPitch() - currentPitch) < 10.0f) {
                            this.silent = false;
                        }
                        this.applyStep(yaw, pitch, (float)event.elapsedSeconds);
                    } else {
                        this.silent = false;
                    }
                }
            } else if (RotationService.claim(100)) {
                if (!this.silent && this.choice("mode") == 3) {
                    this.silent = true;
                }
                if (!this.silent || RotationService.storedRotationValid()) {
                    double fraction = event.timerRenderPartialTicks;
                    Vec3 previous = new Vec3(context.player().field_70169_q, context.player().field_70167_r, context.player().field_70166_s);
                    Vec3 current = new Vec3(context.player().field_70165_t, context.player().field_70163_u, context.player().field_70161_v);
                    Vec3 eye = RotationMath.interpolate(previous, current, fraction).func_72441_c(0.0, 1.62, 0.0);
                    float[] desired = RotationMath.angles(eye, RotationMath.interpolate(this.previousAim, this.currentAim, fraction));
                    if (this.choice("mode") == 4) {
                        this.humanStep(event, currentYaw, currentPitch, desired);
                        return;
                    }
                    float yaw = RotationMath.wrap(desired[0] - currentYaw);
                    float pitch = desired[1] - currentPitch;
                    if (this.choice("mode") == 3 && !this.flag("silent_ignore_manual_aim")) {
                        float restoreYaw = RotationMath.wrap(RotationService.storedYaw() - currentYaw);
                        float restorePitch = RotationService.storedPitch() - currentPitch;
                        float targetYaw = RotationMath.wrap(desired[0] - RotationService.storedYaw());
                        float targetPitch = desired[1] - RotationService.storedPitch();
                        if (RotationMath.magnitude(restoreYaw, restorePitch) < 10.0f && RotationMath.magnitude(targetYaw, targetPitch) < RotationMath.magnitude(yaw, pitch)) {
                            RotationService.add(restoreYaw, restorePitch);
                            return;
                        }
                    }
                    this.applyStep(yaw, pitch, (float)event.elapsedSeconds);
                }
            }
        }
    }

    /**
     * Mode Human: {@link HumanTracker} chases the target like a hand on a mouse (reaction delay, submovements with end
     * point noise, drift, rare lapses). Horizontal speed sets how quick the hand is, vertical speed how much of the
     * vertical error it corrects (0 = a floor of 60 %, 15 and up = all of it), randomization how loose it is.
     */
    private void humanStep(SemanticEvent event, float currentYaw, float currentPitch, float[] desired) {
        float speed = Math.max(0.4f, Math.min(2.0f, this.number("hor_speed") / 15.0f));
        float pitchGain = (0.6f + 0.4f * Math.max(0.0f, Math.min(1.0f, this.number("ver_speed") / 15.0f))) * 0.95f; // never below 0.6: a camera that does not tilt ends up aiming over or under the target
        float noise = 0.5f + this.number("aim_randomization");
        float[] step = this.human.step(currentYaw, currentPitch, desired[0], desired[1], (float)event.elapsedSeconds, speed, pitchGain, noise);
        if (this.flag("require_mouse_moved")) {
            step = AimAssistModule.limitToManual(step[0], step[1], RotationService.manualYaw(), RotationService.manualPitch());
            RotationService.clearManual();
        }
        RotationService.add(step[0], step[1]);
    }

    /** Same rule as the other modes: with "mouse moved" the correction never exceeds what the player's own mouse did. */
    static float[] limitToManual(float yaw, float pitch, float manualYaw, float manualPitch) {
        float yawMagnitude = RotationMath.abs(yaw);
        float pitchMagnitude = RotationMath.abs(pitch);
        float manualYawMagnitude = RotationMath.abs(manualYaw);
        float manualPitchMagnitude = RotationMath.abs(manualPitch);
        if (manualYawMagnitude < yawMagnitude && yaw != 0.0f) {
            yaw *= manualYawMagnitude / yawMagnitude;
        }
        if (manualPitchMagnitude < pitchMagnitude && pitch != 0.0f) {
            pitch *= manualPitchMagnitude / pitchMagnitude;
        }
        return new float[]{yaw, pitch};
    }

    private void applyStep(float yaw, float pitch, float time) {
        float[] step = this.aimStep(yaw, pitch, time, RecoveredRandom.now(), RotationService.manualYaw(), RotationService.manualPitch());
        if (this.flag("require_mouse_moved")) {
            RotationService.clearManual();
        }
        RotationService.add(step[0], step[1]);
    }

    public float[] aimStep(float yaw, float pitch, float time, double now, float manualYaw, float manualPitch) {
        float deadZone = (float)this.range((String)"fov").lower;
        yaw = yaw > 0.0f ? RotationMath.max(yaw - deadZone, 0.0f) : RotationMath.min(yaw + deadZone, 0.0f);
        pitch = pitch > 0.0f ? RotationMath.max(pitch - deadZone, 0.0f) : RotationMath.min(deadZone + pitch, 0.0f);
        int mode = this.choice("mode");
        if (mode != 2) {
            float draw = this.pitchDamping.sample(40.0f, 120.0f, 5.0, now, this.random);
            double slope = -1.0 / (double)draw;
            float magnitudeScale = RotationMath.max((float)(slope * (double)RotationMath.abs(yaw) + 1.0), 0.0f);
            pitch *= magnitudeScale;
        }
        if (mode == 2) {
            if (!this.flag("lock_on_vertical")) {
                pitch = 0.0f;
            }
        } else {
            float hSpeed = this.number("hor_speed");
            float vSpeed = this.number("ver_speed");
            if (mode == 3) {
                hSpeed = RotationMath.max(5.0f, hSpeed);
                if (5.0f > vSpeed) {
                    vSpeed = 5.0f;
                }
            }
            float hHalf = hSpeed * 0.5f;
            float hSquared = hHalf * hHalf;
            float yawFactor = this.horizontalFactor.sample(0.9f, 1.1f, 1.0, now, this.random) * hSquared;
            float vHalf = vSpeed * 0.5f;
            float vSquared = vHalf * vHalf;
            float pitchFactor = this.verticalFactor.sample(0.9f, 1.1f, 1.0, now, this.random) * vSquared;
            float global = this.speedFactor.sample(0.95f, 1.05f, 60.0, now, this.random);
            if (mode == 1) {
                yawFactor *= 5.0f;
                float yawStep = (yawFactor *= global) * time;
                yaw = RotationMath.clamp(-yawStep, yawStep, yaw);
                pitchFactor *= 5.0f;
                float pitchStep = (pitchFactor *= global) * time;
                pitch = RotationMath.clamp(-pitchStep, pitchStep, pitch);
            } else {
                float rawYaw = yawFactor * yaw;
                float rawPitch = pitchFactor * pitch;
                rawYaw *= global;
                rawPitch *= global;
                rawPitch *= time;
                if (!(RotationMath.abs(rawYaw *= time) > RotationMath.abs(yaw))) {
                    yaw = rawYaw;
                }
                if (!(RotationMath.abs(rawPitch) > RotationMath.abs(pitch))) {
                    pitch = rawPitch;
                }
            }
            float bound = (float)((double)RotationMath.abs(yaw) * 0.1);
            pitch += this.pitchNoise.sample(-bound, bound, 1.0, now, this.random);
        }
        if (this.flag("require_mouse_moved")) {
            float yawMagnitude = RotationMath.abs(yaw);
            float pitchMagnitude = RotationMath.abs(pitch);
            float manualYawMagnitude = RotationMath.abs(manualYaw);
            float manualPitchMagnitude = RotationMath.abs(manualPitch);
            boolean adjustYaw = manualYawMagnitude < yawMagnitude && yaw != 0.0f;
            float ratio = manualYawMagnitude / yawMagnitude;
            float scaledYaw = ratio * yaw;
            if (manualPitchMagnitude < pitchMagnitude && pitch != 0.0f) {
                float pitchRatio = manualPitchMagnitude / pitchMagnitude;
                pitch *= pitchRatio;
            }
            if (adjustYaw) {
                yaw = scaledYaw;
            }
        }
        return new float[]{yaw, pitch};
    }

    @Override
    public String statusText() {
        if (!this.findSetting("mode").isConfigured()) {
            return null;
        }
        int index = this.choice("mode");
        return StatusText.label(this.getName(), index);
    }

    private strictfp static final class ServerPosition {
        static final Field X = ReflectionHelper.findField(EntityOtherPlayerMP.class, "otherPlayerMPX", "field_71185_c");
        static final Field Y = ReflectionHelper.findField(EntityOtherPlayerMP.class, "otherPlayerMPY", "field_71182_d");
        static final Field Z = ReflectionHelper.findField(EntityOtherPlayerMP.class, "otherPlayerMPZ", "field_71183_e");

        private ServerPosition() {
        }

        static Vec3 read(EntityOtherPlayerMP player) {
            try {
                return new Vec3(X.getDouble(player), Y.getDouble(player), Z.getDouble(player));
            }
            catch (IllegalAccessException var2) {
                throw new IllegalStateException("Cannot read target interpolation position", var2);
            }
        }
    }

    public strictfp static final class Score {
        public double distance;
        public float health = Float.MAX_VALUE;
        public float angle;
        public int hurtTime = Integer.MAX_VALUE;
        public int tieBreak;

        public Score(double range, float fov) {
            this.distance = range;
            this.angle = fov;
        }
    }

    private strictfp static final class Candidate {
        Vec3 point;
        boolean enabled;

        private Candidate() {
        }
    }
}

