package dev.slinky.module.augustus;

import dev.slinky.inject.ReflectionHelper;
import java.lang.reflect.Field;
import java.util.Map;
import java.util.WeakHashMap;
import net.minecraft.client.settings.KeyBinding;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityLivingBase;

/**
 * Per-tick click bookkeeping that OpenAugustus keeps as statics on {@code EventClick}
 * ({@code clicksThisTick}, {@code recentClicksBuffer}) plus the attack timestamp it stores on
 * {@code Entity.lastDamageAttackTime} (set in {@code PlayerControllerMP.attackEntity}).
 *
 * <p>Order inside a tick (same as Augustus' {@code Minecraft.runTick}): the count of the previous
 * tick is pushed into the buffer and reset, listeners run, then vanilla performs the clicks and
 * {@link #clickExecuted()} counts every {@code clickMouse} call.
 */
public final class ClickState {
    /** Augustus: {@code new StatisticalSampleBuffer(19)} - the last 19 ticks of executed clicks. */
    public static final DoubleSampleWindow recentClicksBuffer = new DoubleSampleWindow(19);
    public static int clicksThisTick = 0;

    private static final Field PRESS_TIME = ReflectionHelper.findField(KeyBinding.class, "pressTime", "field_151474_i");
    private static final Map<Entity, Long> LAST_DAMAGE_ATTACK_TIME = new WeakHashMap<Entity, Long>();

    private ClickState() {
    }

    /** Called once per tick at the start of the click phase (before listeners). */
    public static void beginTick() {
        recentClicksBuffer.add((double)clicksThisTick);
        clicksThisTick = 0;
    }

    /** Called for every vanilla {@code clickMouse} invocation. */
    public static void clickExecuted() {
        ++clicksThisTick;
    }

    public static int pressTime(KeyBinding key) {
        try {
            return PRESS_TIME.getInt(key);
        }
        catch (IllegalAccessException e) {
            throw new IllegalStateException("Cannot read key press time", e);
        }
    }

    public static void setPressTime(KeyBinding key, int value) {
        try {
            PRESS_TIME.setInt(key, value);
        }
        catch (IllegalAccessException e) {
            throw new IllegalStateException("Cannot write key press time", e);
        }
    }

    /**
     * Port of the bookkeeping in {@code PlayerControllerMP.attackEntity}: remember when a living entity
     * that was not in its hurt animation was last attacked (more than 225 ms apart).
     */
    public static synchronized void attackEntity(Entity entity, long now) {
        if (entity instanceof EntityLivingBase && ((EntityLivingBase)entity).field_70737_aN == 0 && now - ClickState.lastDamageAttackTime(entity) > 225L) {
            LAST_DAMAGE_ATTACK_TIME.put(entity, now);
        }
    }

    /** Augustus {@code Entity.lastDamageAttackTime}; 0 until the entity was attacked. */
    public static synchronized long lastDamageAttackTime(Entity entity) {
        Long value = LAST_DAMAGE_ATTACK_TIME.get(entity);
        return value == null ? 0L : value;
    }

    public static synchronized void clearAttackTimes() {
        LAST_DAMAGE_ATTACK_TIME.clear();
    }
}
