package dev.slinky.module.augustus;

import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.impl.AimAssistModule;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.player.EntityPlayer;

/**
 * Port of OpenAugustus {@code CombatTargetUtil.getActiveTargetOrDefault}: the target an enabled aiming module is
 * locked on, otherwise the entity under the crosshair. Augustus checks KillAura, then AimBot, then AimAssist.
 * Slinky has no KillAura or AimBot, so only Aim Assist's target is consulted.
 */
public final class CombatTargets {
    private final ModuleManager modules;

    public CombatTargets(ModuleManager modules) {
        this.modules = modules;
    }

    public EntityLivingBase getActiveTargetOrDefault(EntityLivingBase fallback) {
        Module found = this.modules.find("aimassist");
        if (found instanceof AimAssistModule && found.isEnabled()) {
            EntityPlayer target = ((AimAssistModule)found).currentTarget();
            if (target != null) {
                return target;
            }
        }
        return fallback;
    }
}
