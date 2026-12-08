package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.augustus.ClickState;
import dev.slinky.module.augustus.Clock;
import dev.slinky.module.augustus.CombatOptimization;
import dev.slinky.module.augustus.CombatTargets;
import dev.slinky.module.augustus.DoubleSampleWindow;
import dev.slinky.module.augustus.Rand;
import dev.slinky.module.augustus.RandomizedRange;
import dev.slinky.module.augustus.TimeHelper;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.RangeSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.settings.KeyBinding;
import net.minecraft.enchantment.EnchantmentHelper;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.network.play.server.S12PacketEntityVelocity;
import net.minecraft.network.play.server.S27PacketExplosion;
import net.minecraft.util.MovingObjectPosition;

/**
 * Port of OpenAugustus {@code SmartClicking} ({@code net.augustus.modules.legit}).
 *
 * <p>Suppresses (or turns into a miss, with {@code Fake attacks}) the clicks that would land while the target is
 * inside the configured hurt-time window and a hit could not deal full knockback, forces a click after
 * {@code MaxDuration} click-less ticks, optionally thins clicks to keep a human-looking hit ratio and adds extra
 * clicks while holding a Knockback-enchanted weapon.
 *
 * <p>Events: 41 = Augustus' {@code SilentSlot POST} (start of the click phase, before 40), 40 = {@code EventClick},
 * 2 = packet receive.
 */
public final class SmartClickingModule
extends EvidenceModule {
    private final CombatTargets targets;
    private final RandomizedRange smartHurttimeStart;
    private final RandomizedRange smartHurttimeEnd;
    private final RandomizedRange maxDuration;
    private final RandomizedRange extraClicks;
    private final TimeHelper lastClickTimer = new TimeHelper();
    private final TimeHelper targetTimeoutTimer = new TimeHelper();
    private final DoubleSampleWindow clickRatioWindow = new DoubleSampleWindow(40);
    private boolean shouldSuppressClick;
    private boolean wasSuppressingClick;
    private boolean bypassMaxDuration;
    private EntityLivingBase currentTarget;
    private int ticksWithoutClick;
    private boolean chancePassed = true;
    private long lastEntityAttackTimeMs;
    private boolean smartHurtTimeArmed;
    private long smartHurtTimeTriggerMs;
    private int lastAttackedEntityHurtResistantTime;
    private boolean extraKnockbackClickPending;
    private long lastKnockbackTimeMs;

    public SmartClickingModule(ModuleManager modules) {
        super("smartclicking", "Smart Clicking", ModuleCategory.COMBAT);
        this.targets = new CombatTargets(modules);
        this.smartHurttimeStart = new RandomizedRange((RangeSetting)this.findSetting("smart_hurttime_start"), (BooleanSetting)this.findSetting("smart_hurttime_start_not_in_a_row"));
        this.smartHurttimeEnd = new RandomizedRange((RangeSetting)this.findSetting("smart_hurttime_end"), (BooleanSetting)this.findSetting("smart_hurttime_end_not_in_a_row"));
        this.maxDuration = new RandomizedRange((RangeSetting)this.findSetting("max_duration"), null);
        this.extraClicks = new RandomizedRange((RangeSetting)this.findSetting("extra_clicks_with_knockback_enchantment"), (BooleanSetting)this.findSetting("extra_clicks_with_knockback_enchantment_not_in_a_row"));
    }

    @Override
    public boolean listens(int type) {
        return type == 2 || type == 40 || type == 41;
    }

    /** Augustus {@code onEnable}. */
    @Override
    protected void onEnable(ClientContext c) {
        this.shouldSuppressClick = false;
        this.bypassMaxDuration = false;
        this.currentTarget = null;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        switch (e.type) {
            case 2: {
                if (e.dispatchMode == 0) {
                    this.onPacketReceive(c, e);
                }
                break;
            }
            case 41: {
                if (c.player() != null) {
                    this.syncRanges();
                    this.onPostSilentSlot(c);
                }
                break;
            }
            case 40: {
                this.syncRanges();
                this.onClick(c, e);
                break;
            }
        }
    }

    private void syncRanges() {
        this.smartHurttimeStart.sync();
        this.smartHurttimeEnd.sync();
        this.maxDuration.sync();
        this.extraClicks.sync();
    }

    public boolean isSuppressingClicks() {
        return this.isEnabled() && this.shouldSuppressClick;
    }

    private int pendingClicks(SemanticEvent e, KeyBinding attack) {
        return e.leftClicks + (e.ignoreVanillaClicks ? 0 : ClickState.pressTime(attack));
    }

    private void onClick(ClientContext c, SemanticEvent e) {
        Minecraft mc = c.minecraft();
        KeyBinding attack = mc.field_71474_y.field_74312_F;
        int n = this.pendingClicks(e, attack);
        if (n > 0) {
            this.lastClickTimer.reset();
        }
        if (this.extraKnockbackClickPending) {
            this.extraKnockbackClickPending = false;
            if ((n > 0 || !this.flag("only_if_click_exists")) && (!this.flag("only_while_knockback") || Clock.millis() - this.lastKnockbackTimeMs < 1000L)) {
                int extra = this.extraClicks.nextInt(true) + (n == 0 ? 1 : 0);
                int total = (int)((double)(n + extra) + ClickState.recentClicksBuffer.sum());
                int room = (int)((double)this.number("cps_limiter") - (double)total);
                if (room < 0) {
                    extra = Math.max(0, extra + room);
                }
                e.leftClicks += extra;
            }
        }
        if (!e.criticalHit) {
            n = this.pendingClicks(e, attack);
            boolean forced = false;
            if (n <= 0 && !this.bypassMaxDuration && this.maxDuration.getLastIntValue() < 10 && this.ticksWithoutClick >= this.maxDuration.getLastIntValue() && (this.shouldSuppressClick || this.wasSuppressingClick)) {
                e.leftClicks += 1;
                forced = true;
                this.maxDuration.nextValue();
            }
            n = this.pendingClicks(e, attack);
            if (n > 0) {
                this.ticksWithoutClick = 0;
            } else {
                ++this.ticksWithoutClick;
            }
            boolean fakedAttack = false;
            MovingObjectPosition over = mc.field_71476_x;
            if (this.isSuppressingClicks() && !forced) {
                if (over != null && over.field_72313_a == MovingObjectPosition.MovingObjectType.ENTITY && this.flag("fake_attacks") && e.leftClicks > 0) {
                    over.field_72313_a = MovingObjectPosition.MovingObjectType.MISS;
                    fakedAttack = true;
                } else {
                    e.leftClicks = 0;
                }
                this.clickRatioWindow.add(1.0 - Math.max(0.0, Math.min(1.0, (double)this.number("ratio_strength"))));
            } else {
                this.clickRatioWindow.add((double)e.leftClicks);
                if (this.flag("ratio_bypass") && !this.flag("fake_attacks")) {
                    double mean = this.clickRatioWindow.mean();
                    if (Rand.source.nextDouble() > mean) {
                        e.leftClicks = 0;
                    }
                }
            }
            if (!fakedAttack && e.leftClicks > 0 && over != null && over.field_72313_a == MovingObjectPosition.MovingObjectType.ENTITY) {
                this.lastEntityAttackTimeMs = Clock.millis();
                this.lastAttackedEntityHurtResistantTime = over.field_72308_g.field_70172_ad;
                if (this.smartHurtTimeArmed) {
                    this.smartHurtTimeTriggerMs = Clock.millis();
                    this.smartHurtTimeArmed = false;
                }
            }
        }
    }

    private void onPostSilentSlot(ClientContext c) {
        Minecraft mc = c.minecraft();
        if (this.currentTarget != null && this.targetTimeoutTimer.reached(1500L)) {
            this.currentTarget = null;
        }
        this.wasSuppressingClick = this.shouldSuppressClick;
        this.shouldSuppressClick = false;
        this.bypassMaxDuration = false;
        MovingObjectPosition over = mc.field_71476_x;
        EntityLivingBase active = this.targets.getActiveTargetOrDefault(over != null && over.field_72308_g instanceof EntityLivingBase ? (EntityLivingBase)over.field_72308_g : null);
        if (active != null) {
            this.currentTarget = active;
            this.targetTimeoutTimer.reset();
        }
        if (this.currentTarget != null && this.currentTarget.field_70737_aN == 10) {
            this.chancePassed = Rand.source.nextDouble() <= (double)this.number("chance") / 100.0;
        }
        if (over != null && (over.field_72313_a == MovingObjectPosition.MovingObjectType.ENTITY || this.flag("reduce_clicking_in_air")) && over.field_72308_g instanceof EntityLivingBase) {
            if (this.currentTarget != null && this.currentTarget.field_70737_aN == 10) {
                this.smartHurttimeStart.nextValue();
                this.smartHurttimeEnd.nextValue();
            }
            if (this.chancePassed && this.currentTarget != null) {
                int hurt = this.currentTarget.field_70737_aN;
                boolean inWindow = hurt > this.smartHurttimeStart.getLastIntValue() && hurt <= this.smartHurttimeEnd.getLastIntValue();
                float yaw = c.player().field_70177_z;
                boolean reduceKnockback = CombatOptimization.shouldReduceSprintKnockback(c.player(), this.currentTarget, yaw);
                if (this.flag("smart_hurttime")) {
                    if (Clock.millis() - this.lastEntityAttackTimeMs > 600L && this.lastAttackedEntityHurtResistantTime > 4) {
                        this.smartHurtTimeArmed = true;
                    }
                    if (!inWindow && this.currentTarget.field_70737_aN > 0 && reduceKnockback && !this.smartHurtTimeArmed && Clock.millis() - this.smartHurtTimeTriggerMs < 500L) {
                        inWindow = true;
                    }
                }
                if (inWindow && reduceKnockback) {
                    this.shouldSuppressClick = true;
                }
                if (!reduceKnockback && EnchantmentHelper.func_77501_a((EntityLivingBase)c.player()) > 0 && this.flag("extra_clicks_with_knockback_enchantment_bool") && !this.lastClickTimer.reached(500L)) {
                    this.extraKnockbackClickPending = true;
                }
            }
        } else {
            this.bypassMaxDuration = false;
        }
    }

    private void onPacketReceive(ClientContext c, SemanticEvent e) {
        if (e.packet instanceof S27PacketExplosion) {
            S27PacketExplosion packet = (S27PacketExplosion)e.packet;
            if (Math.abs(packet.func_149149_c()) > 0.0f || Math.abs(packet.func_149147_e()) > 0.0f) {
                this.lastKnockbackTimeMs = Clock.millis();
            }
        }
        if (e.packet instanceof S12PacketEntityVelocity) {
            S12PacketEntityVelocity packet = (S12PacketEntityVelocity)e.packet;
            if (c.player() != null && packet.func_149412_c() == c.player().func_145782_y() && (Math.abs(packet.func_149411_d()) > 0 || Math.abs(packet.func_149409_f()) > 0)) {
                this.lastKnockbackTimeMs = Clock.millis();
            }
        }
    }
}
