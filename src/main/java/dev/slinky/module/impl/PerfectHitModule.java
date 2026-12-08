package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.MinecraftFields;
import dev.slinky.client.SemanticEvent;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.augustus.ActionRateAccumulator;
import dev.slinky.module.augustus.ClickState;
import dev.slinky.module.augustus.Clock;
import dev.slinky.module.augustus.RandomizedRange;
import dev.slinky.module.augustus.TickCounter;
import dev.slinky.module.augustus.TimeHelper;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.RangeSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.settings.KeyBinding;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.monster.EntityBlaze;
import net.minecraft.util.MovingObjectPosition;

/**
 * Port of OpenAugustus {@code PerfectHit} ({@code net.augustus.modules.legit}).
 *
 * <p>While the entity under the crosshair is hittable again ({@code hurtTime <= 1}) and the player clicked
 * within {@code MaxDelaySinceLastHit}, it adds clicks at a randomised CPS, so a hit lands the first tick the target's
 * invulnerability ends. Clicks are produced per tick by {@link ActionRateAccumulator}s fed with a re-rolled CPS.
 * Runs on the click-phase event (40) every tick, like Augustus' {@code EventClick}.
 */
public final class PerfectHitModule
extends EvidenceModule {
    private final RandomizedRange cps;
    private final RandomizedRange cpsRecalculateDelay;
    private final RandomizedRange dcps;
    private final RandomizedRange dcpsRecalculateDelay;
    private final TimeHelper timeHelper = new TimeHelper();
    private final ActionRateAccumulator cpsAccumulator = new ActionRateAccumulator(20, 0.0);
    private final ActionRateAccumulator dcpsAccumulator = new ActionRateAccumulator(20, 0.0);
    private final TickCounter cpsRecalculateCounter = new TickCounter();
    private final TickCounter dcpsRecalculateCounter = new TickCounter();

    public PerfectHitModule() {
        super("perfecthit", "Perfect Hit", ModuleCategory.COMBAT);
        this.cps = new RandomizedRange((RangeSetting)this.findSetting("cps"), (BooleanSetting)this.findSetting("cps_not_in_a_row"));
        this.cpsRecalculateDelay = new RandomizedRange((RangeSetting)this.findSetting("cps_recalculate_delay"), null);
        this.dcps = new RandomizedRange((RangeSetting)this.findSetting("dcps"), (BooleanSetting)this.findSetting("dcps_not_in_a_row"));
        this.dcpsRecalculateDelay = new RandomizedRange((RangeSetting)this.findSetting("dcps_recalculate_delay"), null);
    }

    @Override
    public boolean listens(int type) {
        return type == 40;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == 40) {
            this.onClick(c, e);
        }
    }

    private void syncRanges() {
        this.cps.sync();
        this.cpsRecalculateDelay.sync();
        this.dcps.sync();
        this.dcpsRecalculateDelay.sync();
    }

    /** Augustus {@code canPerfectHit()}: recently clicked, and the crosshair entity can be hit again. */
    public boolean canPerfectHit(ClientContext c) {
        Minecraft mc = c.minecraft();
        if (this.isEnabled() && mc.field_71462_r == null && c.player() != null) {
            MovingObjectPosition over = mc.field_71476_x;
            return !this.timeHelper.reached((double)this.number("max_delay_since_last_hit")) && over != null && over.field_72313_a == MovingObjectPosition.MovingObjectType.ENTITY && over.field_72308_g instanceof EntityLivingBase && ((EntityLivingBase)over.field_72308_g).field_70737_aN <= 1;
        }
        return false;
    }

    private void onClick(ClientContext c, SemanticEvent e) {
        this.syncRanges();
        Minecraft mc = c.minecraft();
        KeyBinding attack = mc.field_71474_y.field_74312_F;
        boolean force = this.flag("force_perfect_hit_clicks");
        int before = e.leftClicks + Math.max(0, ClickState.pressTime(attack));
        if (c.player() != null && !c.player().func_71039_bw() && (ClickState.pressTime(attack) > 0 || e.leftClicks > 0)) {
            this.timeHelper.reset();
        }
        if (this.canPerfectHit(c) && (e.leftClicks <= 0 && (ClickState.pressTime(attack) <= 0 || e.ignoreVanillaClicks) || force)) {
            if (force) {
                e.leftClicks = 0;
                while (attack.func_151468_f()) {
                }
            }
            if (this.cpsRecalculateCounter.hasReached(this.cpsRecalculateDelay.getLastIntValue())) {
                this.cpsRecalculateCounter.reset();
                this.cpsRecalculateDelay.nextSecureValue();
                this.cps.nextSecureValue();
            }
            if (this.dcpsRecalculateCounter.hasReached(this.dcpsRecalculateDelay.getLastIntValue())) {
                this.dcpsRecalculateCounter.reset();
                this.dcpsRecalculateDelay.nextSecureValue();
                this.dcps.nextSecureValue();
            }
            int clicks = this.cpsAccumulator.accumulate(this.adjustClickCount(c, this.cps.getLastIntValue()));
            if (clicks > 0) {
                clicks += this.dcpsAccumulator.accumulate(this.adjustClickCount(c, this.dcps.getLastIntValue()));
            }
            e.leftClicks += clicks;
        }
        this.cpsRecalculateCounter.increment();
        this.dcpsRecalculateCounter.increment();
        if (this.flag("debug")) {
            this.report(c, e, before);
        }
    }

    /** One chat line per tick in which the crosshair target can be hit again: what Perfect Hit saw and did. */
    private void report(ClientContext c, SemanticEvent e, int before) {
        MovingObjectPosition over = c.minecraft().field_71476_x;
        if (over == null || over.field_72313_a != MovingObjectPosition.MovingObjectType.ENTITY || !(over.field_72308_g instanceof EntityLivingBase)) {
            return;
        }
        EntityLivingBase target = (EntityLivingBase)over.field_72308_g;
        if (target.field_70737_aN > 1) {
            return;
        }
        int counter = MinecraftFields.leftClickCounter(c.minecraft());
        StringBuilder sb = new StringBuilder("[PerfectHit] hurt=").append(target.field_70737_aN).append(" clicks before=").append(before).append(" after=").append(e.leftClicks + Math.max(0, ClickState.pressTime(c.minecraft().field_71474_y.field_74312_F)));
        sb.append(" recent=").append(this.timeHelper.getTime()).append("ms");
        if (this.timeHelper.reached((double)this.number("max_delay_since_last_hit"))) {
            sb.append(" NOT-RECENT");
        }
        if (c.player().func_71039_bw()) {
            sb.append(" USING-ITEM");
        }
        if (counter > 0) {
            sb.append(" HIT-DELAY=").append(counter);
        }
        c.player().func_145747_a((net.minecraft.util.IChatComponent)new net.minecraft.util.ChatComponentText(sb.toString()));
    }

    /** Debug: a click Perfect Hit (or anyone) produced was cancelled by an event 14 listener. */
    public void noteCancelled(ClientContext c) {
        MovingObjectPosition over = c.minecraft().field_71476_x;
        if (this.flag("debug") && over != null && over.field_72308_g instanceof EntityLivingBase && ((EntityLivingBase)over.field_72308_g).field_70737_aN <= 1) {
            c.player().func_145747_a((net.minecraft.util.IChatComponent)new net.minecraft.util.ChatComponentText("[PerfectHit] click CANCELLED by a before-attack listener (Hit Select, Auto Block, ...)"));
        }
    }

    /**
     * Augustus {@code shouldReduceCpsForTarget}: a Blaze that is not in its hurt animation and was last hit
     * 75-225 ms ago cannot take damage yet, so no clicks are produced for it.
     */
    private boolean shouldReduceCpsForTarget(ClientContext c) {
        MovingObjectPosition over = c.minecraft().field_71476_x;
        if (this.flag("reduce_cps_if_you_can_not_hit_a_target") && over != null && over.field_72308_g instanceof EntityBlaze) {
            EntityLivingBase hit = (EntityLivingBase)over.field_72308_g;
            long since = Clock.millis() - ClickState.lastDamageAttackTime(hit);
            return hit.field_70737_aN == 0 && since > 75L && since < 225L;
        }
        return false;
    }

    private int adjustClickCount(ClientContext c, int n) {
        return this.shouldReduceCpsForTarget(c) ? 0 : n;
    }

    /**
     * Called after every {@code clickMouse}. Augustus ships its Fixes module switched on with hit delay fix "Default":
     * a swing that hits nothing sets {@code leftClickCounter} to 10 in vanilla (every click of the next ten ticks is
     * silently dropped) and Augustus sets it back to 0 on the spot. Without that, one missed swing is enough to lose the
     * click that Perfect Hit times for the first hittable tick - the "Lost Hit" Augustus' debug module reports.
     */
    public void afterClick(ClientContext c, int counterBefore) {
        MovingObjectPosition over = c.minecraft().field_71476_x;
        if (this.flag("debug") && counterBefore > 0 && over != null && over.field_72308_g instanceof EntityLivingBase && ((EntityLivingBase)over.field_72308_g).field_70737_aN <= 1) {
            c.player().func_145747_a((net.minecraft.util.IChatComponent)new net.minecraft.util.ChatComponentText("[PerfectHit] LOST HIT: click dropped by the hit delay (" + counterBefore + ")"));
        }
        if (this.flag("no_hit_delay_after_miss") && counterBefore <= 0 && MinecraftFields.leftClickCounter(c.minecraft()) == 10) {
            MinecraftFields.setLeftClickCounter(c.minecraft(), 0);
        }
    }
}
