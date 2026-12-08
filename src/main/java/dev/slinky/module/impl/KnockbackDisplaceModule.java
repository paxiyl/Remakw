package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.MinecraftFields;
import dev.slinky.client.RelationshipService;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.client.rotation.RotationService;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.augustus.ClickState;
import dev.slinky.module.augustus.CombatTargets;
import dev.slinky.module.augustus.EntityPick;
import dev.slinky.module.augustus.KnockbackTrajectory;
import dev.slinky.module.augustus.PlayerMotion;
import dev.slinky.module.augustus.RandomizedRange;
import dev.slinky.module.augustus.TimeHelper;
import dev.slinky.setting.NumberSetting;
import dev.slinky.setting.RangeSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.entity.EntityPlayerSP;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.util.BlockPos;
import net.minecraft.util.ChatComponentText;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.world.World;

/**
 * Knockback Displace, rebuilt on the logic of OpenAugustus {@code KBDisplacement}.
 *
 * <p>Every tick, before the crosshair is picked, an idle player (no click for 250 ms; or the aiming module's target)
 * who is sprinting and looks at a living entity turns the <em>sent</em> rotation by a yaw offset (Constant mode) or
 * towards the yaw that throws the target off an edge (Dynamic mode), provided the player could still reach the target
 * from where the displaced move would take them. The following tick the rotation is back and, if no click happened,
 * one attack is forced while the server still holds the displaced yaw, so the sprint/enchantment knockback of that hit
 * points along the displaced direction.
 *
 * <p>Kept from the previous Slinky implementation: the rotation hand-over ({@link RotationService}: camera stays on the
 * real view, rotation is restored right after the displaced packet), "Hide rotation from players" and the movement
 * remap guard. Not ported: the hotkey direction groups and the compass HUD.
 */
public strictfp final class KnockbackDisplaceModule
extends EvidenceModule {
    private final WeaponsModule weapons;
    private final ModuleManager modules;
    private final CombatTargets targets;
    private final TimeHelper timeHelper = new TimeHelper();
    private final RandomizedRange yawOffset;
    private final RandomizedRange pitchOffset;
    /** Augustus {@code displacing}: a displaced rotation was requested on the previous early tick. */
    private boolean displacing;
    private boolean pendingForceAttack;
    private boolean packetPending;
    private boolean active;
    private boolean wasActive;
    private float retainedYaw;
    private float retainedPitch;

    public KnockbackDisplaceModule(WeaponsModule weapons, ModuleManager modules) {
        super("knockbackdisplace", "Knockback Displace", ModuleCategory.COMBAT);
        this.weapons = weapons;
        this.modules = modules;
        this.targets = new CombatTargets(modules);
        this.yawOffset = new RandomizedRange((RangeSetting)this.findSetting("yaw_offset"), null);
        this.pitchOffset = new RandomizedRange((RangeSetting)this.findSetting("pitch_offset"), null);
    }

    @Override
    public boolean listens(int t) {
        return t == 0 || t == 3 || t == 13 || t == 18 || t == 40;
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.displacing = false;
        this.pendingForceAttack = false;
    }

    @Override
    public synchronized void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == 3) {
            if (this.packetPending) {
                e.dispatchMode = 1;
            }
        } else if (e.type == 13) {
            if (this.active || this.wasActive) {
                e.remapMovement = false;
            }
        } else if (e.type == 0) {
            this.earlyTick(c);
        } else if (e.type == 18) {
            this.update(c);
        } else if (e.type == 40) {
            this.onClick(c, e);
        }
    }

    /** Augustus {@code onEarlyTick}. */
    private void earlyTick(ClientContext c) {
        if (this.displacing) {
            // Augustus restores here; Slinky already restored at the end of the displaced tick (see update()).
            this.displacing = false;
            return;
        }
        this.yawOffset.sync();
        if (!c.inputReady() || !c.player().func_70051_ag()) {
            return;
        }
        EntityLivingBase entity = this.findTargetEntity(c);
        if (entity == null || (double)entity.field_70737_aN > (double)this.number("max_hurt_time")) {
            return;
        }
        double[] predicted = KnockbackDisplaceModule.predictedPosition(entity);
        Float yaw = this.computeDisplacementYaw(c, entity, predicted);
        if (yaw == null) {
            return;
        }
        EntityPlayerSP player = c.player();
        double[] self = PlayerMotion.predictPosition(player, c.world(), yaw.floatValue());
        double eyeX = self[0];
        double eyeY = self[1] + (double)player.func_70047_e();
        double eyeZ = self[2];
        double[] near = EntityPick.nearestPointAt(eyeX, eyeY, eyeZ, entity, (double)player.field_70131_O, predicted[0], predicted[1], predicted[2]);
        double dx = near[0] - eyeX;
        double dy = near[1] - eyeY;
        double dz = near[2] - eyeZ;
        if (Math.sqrt(dx * dx + dy * dy + dz * dz) > this.effectiveAttackRange(c)) {
            return;
        }
        if (!RotationService.claim(200)) {
            return;
        }
        this.retainedYaw = player.field_70177_z;
        this.retainedPitch = player.field_70125_A;
        float pitchTarget = Math.max(-90.0f, Math.min(90.0f, this.retainedPitch + (float)this.pitchOffset.nextDecimal()));
        RotationService.retain(c, false, this.retainedYaw, this.retainedPitch);
        this.active = true;
        RotationService.add(RotationMath.wrap(yaw.floatValue() - this.retainedYaw), pitchTarget - this.retainedPitch);
        RotationService.applyPending(c);
        if (this.flag("hide_rotation")) {
            this.packetPending = true;
        }
        this.displacing = true;
        if (this.flag("debug")) {
            float delta = KnockbackTrajectory.angleDelta(player.field_70165_t, player.field_70161_v, predicted[0], predicted[2], yaw.floatValue());
            player.func_145747_a((net.minecraft.util.IChatComponent)new ChatComponentText("Displaced knockback by: " + delta));
        }
    }

    /** Augustus {@code onClick}. */
    private void onClick(ClientContext c, SemanticEvent e) {
        int clicks = Math.max(0, ClickState.pressTime(c.minecraft().field_71474_y.field_74312_F)) + e.leftClicks;
        if (clicks > 0) {
            this.timeHelper.reset();
        }
        if (this.pendingForceAttack) {
            MovingObjectPosition over = c.minecraft().field_71476_x;
            if (over != null && over.field_72308_g instanceof EntityLivingBase && clicks == 0 && this.flag("force_attack")) {
                // A hit that is still locked by the miss delay would be lost; the previous implementation cleared it too.
                MinecraftFields.setLeftClickCounter(c.minecraft(), 0);
                e.leftClicks += 1;
            }
            this.pendingForceAttack = false;
        }
        if (this.displacing) {
            this.pendingForceAttack = true;
        }
    }

    /** Augustus {@code findTargetEntity}. */
    private EntityLivingBase findTargetEntity(ClientContext c) {
        EntityLivingBase found;
        if (this.flag("only_at_aim_target")) {
            found = this.targets.getActiveTargetOrDefault(null);
        } else {
            if (!this.timeHelper.reached(250L)) {
                return null;
            }
            EntityPlayerSP player = c.player();
            Entity hit = EntityPick.pick(c.minecraft(), player.field_70177_z, player.field_70125_A, 4.0, 0.0);
            found = hit instanceof EntityLivingBase ? this.targets.getActiveTargetOrDefault((EntityLivingBase)hit) : null;
        }
        if (found instanceof EntityPlayer && !RelationshipService.hostile((Entity)found)) {
            return null;
        }
        return found;
    }

    /** Augustus {@code EntityLivingBase.getPredictedPosition}: where the client interpolation puts the entity next tick. */
    public static double[] predictedPosition(EntityLivingBase entity) {
        int steps = dev.slinky.client.packet.TimingAccess.interpolationTicks((Entity)entity);
        if (steps > 0) {
            net.minecraft.util.Vec3 server = dev.slinky.client.packet.TimingAccess.server((Entity)entity);
            return new double[]{entity.field_70165_t + (server.field_72450_a - entity.field_70165_t) / (double)steps, entity.field_70163_u + (server.field_72448_b - entity.field_70163_u) / (double)steps, entity.field_70161_v + (server.field_72449_c - entity.field_70161_v) / (double)steps};
        }
        return new double[]{entity.field_70165_t, entity.field_70163_u, entity.field_70161_v};
    }

    /** Augustus {@code getEffectiveAttackRange}. */
    private double effectiveAttackRange(ClientContext c) {
        Module reach = this.modules.find("reach");
        if (reach != null && reach.isEnabled() && reach.findSetting("distance") instanceof NumberSetting) {
            return (double)((NumberSetting)reach.findSetting("distance")).floatValue();
        }
        return c.minecraft().field_71442_b.func_78758_h() ? 4.5 : 3.0;
    }

    /** Augustus {@code KBDisplacementMode.computeDisplacementYaw} for the selected mode. */
    private Float computeDisplacementYaw(ClientContext c, EntityLivingBase entity, double[] predicted) {
        if (this.choice("mode") == 1) {
            Float dynamic = this.dynamicYaw(c, entity, predicted);
            if (dynamic != null) {
                return dynamic;
            }
            return this.choice("dynamic_fallback_mode") == 0 ? Float.valueOf(this.constantYaw(c)) : null;
        }
        return Float.valueOf(this.constantYaw(c));
    }

    private float constantYaw(ClientContext c) {
        return KnockbackTrajectory.wrap180(c.player().field_70177_z + (float)this.yawOffset.nextValue());
    }

    private Float dynamicYaw(ClientContext c, EntityLivingBase entity, double[] predicted) {
        int fall = (int)this.number("min_fall_down_distance");
        int candidates = (int)this.number("candidates");
        World world = c.world();
        KnockbackTrajectory.Ground ground = (x, y, z) -> world.func_175623_d(new BlockPos(x, y, z));
        float best = 0.0f;
        double bestScore = Double.NEGATIVE_INFINITY;
        float step = 360.0f / (float)candidates;
        for (int i = 0; i < candidates; ++i) {
            float yaw = (float)i * step;
            KnockbackTrajectory.Result result = KnockbackTrajectory.simulate(ground, c.player().field_70165_t, c.player().field_70161_v, predicted[0], predicted[1], predicted[2], entity.field_70159_w, entity.field_70181_x, entity.field_70179_y, (double)entity.field_70130_N, yaw, fall);
            if (!(result.dropScore > bestScore) || !result.fallsOffEdge) continue;
            bestScore = result.dropScore;
            best = yaw;
        }
        return bestScore <= 0.0 ? null : Float.valueOf(KnockbackTrajectory.wrap180(best));
    }

    /** End of the displaced tick: put the real rotation back (the displaced packet was already sent by the player update). */
    private void update(ClientContext c) {
        this.wasActive = this.active;
        if (!c.inputReady()) {
            this.active = false;
            this.displacing = false;
            this.pendingForceAttack = false;
        } else if (this.active) {
            if (RotationService.claim(200)) {
                float yaw = this.retainedYaw - (c.player().field_70177_z + RotationService.pendingYaw());
                float pitch = this.retainedPitch - (c.player().field_70125_A + RotationService.pendingPitch());
                RotationService.add(RotationMath.wrap(yaw), pitch);
                RotationService.applyPending(c);
            }
            this.active = false;
        }
        this.packetPending = this.wasActive && this.flag("hide_rotation");
    }

    @Override
    public synchronized void onWorldUnload(ClientContext c) {
        this.clear();
    }

    private void clear() {
        this.wasActive = false;
        this.active = false;
        this.packetPending = false;
        this.displacing = false;
        this.pendingForceAttack = false;
        this.retainedPitch = 0.0f;
        this.retainedYaw = 0.0f;
    }

    @Override
    public String statusText() {
        return !this.findSetting("mode").isConfigured() ? null : StatusText.label(this.getName(), this.choice("mode"));
    }
}
