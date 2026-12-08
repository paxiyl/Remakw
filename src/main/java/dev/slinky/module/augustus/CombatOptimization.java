package dev.slinky.module.augustus;

import dev.slinky.inject.ReflectionHelper;
import java.lang.reflect.Field;
import net.minecraft.client.entity.EntityPlayerSP;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.MathHelper;
import net.minecraft.util.Vec3;

/**
 * Port of OpenAugustus {@code CombatOptimizationUtil.shouldReduceSprintKnockback} and
 * {@code getPredictedEntityPosition}.
 *
 * <p><b>What the original really computes.</b> Augustus predicts the attacker's position one tick ahead twice,
 * once with the attack's knockback slowdown applied and once without it
 * ({@code PlayerUtil.predictNextTickWithAttack(true/false, ...)}), and returns whether the first predicted eye
 * position is at least as far from the target box as the second. The slowdown is applied only when
 * {@code target.attackEntityFrom(...)} returns {@code true}; on a client world that call always returns
 * {@code false} ({@code EntityLivingBase}/{@code Entity} return early when {@code worldObj.isRemote}), so both
 * predictions run the identical code on the identical input and the comparison is {@code d >= d}, i.e. always
 * {@code true}. The full movement replay (collision, step, slipperiness) therefore cannot influence the result
 * and is not ported; {@link #attackLands(Entity)} is the one place that models the gate.
 */
public final class CombatOptimization {
    private CombatOptimization() {
    }

    /** Result of {@code target.attackEntityFrom(DamageSource.causePlayerDamage(player), damage)} on a client world. */
    static boolean attackLands(Entity target) {
        return false;
    }

    private static final Field STEPS = ReflectionHelper.findField(EntityLivingBase.class, "newPosRotationIncrements", "field_70716_bi");
    private static final Field NEW_X = ReflectionHelper.findField(EntityLivingBase.class, "newPosX", "field_70709_bj");
    private static final Field NEW_Y = ReflectionHelper.findField(EntityLivingBase.class, "newPosY", "field_70710_bk");
    private static final Field NEW_Z = ReflectionHelper.findField(EntityLivingBase.class, "newPosZ", "field_110152_bk");

    /**
     * {@code CombatOptimizationUtil.getPredictedEntityPosition}: where the entity will be after its next
     * position-interpolation step. Augustus' fallback {@code getInterpolatedPos(1.0F)} is the entity's
     * current position at partial tick 1.
     */
    public static Vec3 predictedEntityPosition(Entity entity) {
        if (entity instanceof EntityLivingBase) {
            EntityLivingBase e = (EntityLivingBase)entity;
            try {
                int steps = STEPS.getInt(e);
                if (steps > 0) {
                    return new Vec3(e.field_70165_t + (NEW_X.getDouble(e) - e.field_70165_t) / (double)steps, e.field_70163_u + (NEW_Y.getDouble(e) - e.field_70163_u) / (double)steps, e.field_70161_v + (NEW_Z.getDouble(e) - e.field_70161_v) / (double)steps);
                }
            }
            catch (IllegalAccessException ex) {
                throw new IllegalStateException("Cannot read interpolation state", ex);
            }
        }
        return new Vec3(entity.field_70165_t, entity.field_70163_u, entity.field_70161_v);
    }

    /** {@code EntityBoundsUtil.createPlayerBoundingBox(pos, false)}: 0.6 x 1.8 box standing on {@code pos}. */
    public static AxisAlignedBB playerBox(Vec3 pos) {
        double half = (double)(0.6f / 2.0f);
        return new AxisAlignedBB(pos.field_72450_a - half, pos.field_72448_b, pos.field_72449_c - half, pos.field_72450_a + half, pos.field_72448_b + (double)1.8f, pos.field_72449_c + half);
    }

    /** One-tick extrapolation of the attacker's eye position, with the attack slowdown (0.6) only if the attack lands. */
    static Vec3 predictAttackerEye(boolean withAttack, Entity target, EntityPlayerSP me) {
        double mx = me.field_70159_w;
        double mz = me.field_70179_y;
        if (withAttack && CombatOptimization.attackLands(target)) {
            mx *= 0.6;
            mz *= 0.6;
        }
        return new Vec3(me.field_70165_t + mx, me.field_70163_u + (double)me.func_70047_e(), me.field_70161_v + mz);
    }

    private static double distanceToBox(Vec3 point, AxisAlignedBB box) {
        Vec3 nearest = new Vec3(MathHelper.func_151237_a(point.field_72450_a, box.field_72340_a, box.field_72336_d), MathHelper.func_151237_a(point.field_72448_b, box.field_72338_b, box.field_72337_e), MathHelper.func_151237_a(point.field_72449_c, box.field_72339_c, box.field_72334_f));
        return point.func_72438_d(nearest);
    }

    /** {@code CombatOptimizationUtil.shouldReduceSprintKnockback(entity, yaw)}. */
    public static boolean shouldReduceSprintKnockback(EntityPlayerSP me, Entity entity, float yaw) {
        Vec3 withAttack = CombatOptimization.predictAttackerEye(true, entity, me);
        Vec3 withoutAttack = CombatOptimization.predictAttackerEye(false, entity, me);
        double border = (double)entity.func_70111_Y();
        AxisAlignedBB box = CombatOptimization.playerBox(CombatOptimization.predictedEntityPosition(entity)).func_72314_b(border, border, border);
        return CombatOptimization.distanceToBox(withAttack, box) >= CombatOptimization.distanceToBox(withoutAttack, box);
    }
}
