/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  dev.slinky.client.ClientContext
 *  dev.slinky.client.KeyState
 *  dev.slinky.client.SemanticEvent
 *  dev.slinky.client.StatusText
 *  dev.slinky.client.rotation.RecoveredRandom
 *  dev.slinky.client.rotation.RecoveredRandom$Smooth
 *  dev.slinky.client.rotation.RotationMath
 *  dev.slinky.module.EvidenceModule
 *  dev.slinky.module.ModuleCategory
 *  dev.slinky.module.impl.WeaponsModule
 *  net.minecraft.client.settings.GameSettings
 *  net.minecraft.client.settings.KeyBinding
 */
package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.impl.WeaponsModule;
import net.minecraft.client.settings.GameSettings;
import net.minecraft.client.settings.KeyBinding;

public strictfp final class SprintResetModule
extends EvidenceModule {
    private final State state = new State();
    private final WeaponsModule weapons;
    private KeyBinding heldKey;
    private int zestCycle;
    private boolean zestHolding;
    private boolean zestActive;

    public SprintResetModule(WeaponsModule weapons) {
        super("sprintreset", "Sprint Reset", ModuleCategory.COMBAT);
        this.weapons = weapons;
    }

    public boolean listens(int type) {
        return type == 17;
    }

    @Override
    public boolean settingVisible(String key) {
        if (key.equals("zest_hits")) {
            return this.choice("mode") == 3;
        }
        return true;
    }

    private Action action(final ClientContext context) {
        return new Action(){

            @Override
            public void apply(boolean active) {
                if (SprintResetModule.this.choice("mode") == 3) {
                    SprintResetModule.this.applyZestTap(context, active);
                    return;
                }
                int mode = SprintResetModule.this.choice("mode");
                GameSettings keys = context.minecraft().field_71474_y;
                KeyBinding key = mode == 2 ? keys.field_151444_V : (mode == 1 ? keys.field_74311_E : keys.field_74351_w);
                if (SprintResetModule.this.heldKey != null && SprintResetModule.this.heldKey != key) {
                    KeyState.restore((KeyBinding)SprintResetModule.this.heldKey);
                    SprintResetModule.this.heldKey = null;
                }
                if (mode == 2 && context.player() != null) {
                    context.player().func_70031_b(!active);
                }
                if (active) {
                    KeyState.set((KeyBinding)key, (mode == 1 ? 1 : 0) != 0);
                    SprintResetModule.this.heldKey = key;
                } else {
                    KeyState.restore((KeyBinding)key);
                    SprintResetModule.this.heldKey = null;
                }
            }
        };
    }

    public void onEvent(ClientContext context, SemanticEvent event) {
        if (event.type == 17) {
            boolean ready = context.ready() && context.minecraft().field_71415_G && context.minecraft().field_71462_r == null;
            boolean weaponAllowed = !this.flag("require_weapon") || ready && this.weapons.isAllowed(context.player().func_70694_bm(), context.player().field_71071_by.field_70461_c);
            this.state.update(ready, RecoveredRandom.now(), ready && context.player().field_70173_aa == context.player().func_142013_aG(), ready ? context.player().field_70737_aN : 0, this.number("delay"), this.number("duration"), this.flag("randomize"), this.flag("wait_for_damage"), weaponAllowed, RecoveredRandom.SHARED, this.action(context));
        }
    }

    private void reset(ClientContext context) {
        this.state.reset(this.action(context));
        if (this.heldKey != null) {
            KeyState.restore((KeyBinding)this.heldKey);
            this.heldKey = null;
        }
        this.zestCycle = 0;
        this.zestHolding = false;
        this.zestActive = false;
    }

    /**
     * ZestTap mode: instead of reacting to every detected hit like WTap/Sneak/NoStop,
     * this only releases forward movement (and cancels sprint) on every 3rd hit of a
     * combo cycle, so the first two hits keep full sprint speed and only the knockback
     * hit gets the sprint-reset treatment. Ported from the standalone ZestTap script's
     * "release on confirmed 3rd hit" concept into this module's existing hold/duration
     * timing instead of its separate CPS/autoclicker timing (out of scope for this module).
     * The "active" flag is re-asserted every tick for the whole hold window (same as the
     * other modes), so the cycle counter only advances on the rising edge of "active",
     * i.e. once per actual hit, not once per tick.
     */
    private void applyZestTap(ClientContext context, boolean active) {
        KeyBinding forwardKey = context.minecraft().field_71474_y.field_74351_w;
        int hits = Math.max(1, Math.round(this.number("zest_hits")));
        if (active) {
            if (!this.zestActive) {
                this.zestActive = true;
                this.zestCycle = this.zestCycle % hits + 1;
                if (this.zestCycle == hits) {
                    if (this.heldKey != null && this.heldKey != forwardKey) {
                        KeyState.restore((KeyBinding)this.heldKey);
                    }
                    this.heldKey = forwardKey;
                    this.zestHolding = true;
                } else {
                    this.zestHolding = false;
                }
            }
            if (this.zestHolding) {
                KeyState.set((KeyBinding)forwardKey, false);
                if (context.player() != null) {
                    context.player().func_70031_b(false);
                }
            }
        } else {
            this.zestActive = false;
            if (this.zestHolding) {
                KeyState.restore((KeyBinding)forwardKey);
                this.heldKey = null;
                this.zestHolding = false;
            }
        }
    }

    protected void onDisable(ClientContext context) {
        this.reset(context);
    }

    public void onWorldUnload(ClientContext context) {
        this.reset(context);
    }

    public String statusText() {
        if (!this.findSetting("mode").isConfigured()) {
            return null;
        }
        int index = this.choice("mode");
        return StatusText.label((String)this.getName(), (int)index);
    }

    public strictfp static final class State {
        public int phase;
        public int sampleCount;
        public float timer;
        public double lastSampleTime;
        public boolean haveState;
        private final RecoveredRandom.Smooth delayRandom = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth durationRandom = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth gateRandom = new RecoveredRandom.Smooth();

        public void reset(Action action) {
            if (this.phase == 2) {
                action.apply(false);
            }
            this.phase = 0;
            this.haveState = false;
            this.timer = 0.0f;
        }

        public void update(boolean ready, double now, boolean countersEqual, int damage, float delay, float duration, boolean randomize, boolean waitDamage, boolean weaponAllowed, RecoveredRandom random, Action action) {
            if (!ready) {
                this.reset(action);
            } else {
                if (now - this.lastSampleTime >= 0.5 && countersEqual) {
                    this.lastSampleTime = now;
                    this.haveState = true;
                }
                ++this.sampleCount;
                if (damage == 10) {
                    this.sampleCount = 0;
                }
                if (this.timer > 0.0f) {
                    this.timer += -1.0f;
                    if (this.timer > 0.0f) {
                        if (this.phase == 2) {
                            action.apply(true);
                        }
                        return;
                    }
                }
                if (this.phase == 2) {
                    action.apply(false);
                    this.phase = 0;
                } else if (this.phase == 1) {
                    action.apply(true);
                    this.phase = 2;
                    this.haveState = false;
                    if (randomize) {
                        float sample = this.durationRandom.sample(0.0f, 1.0f, 30.0, now, random);
                        duration = RotationMath.max((float)0.0f, (float)(duration - sample));
                        if (this.gateRandom.gate(0.05f, 0.1f, 30.0, now, random)) {
                            duration += random.interval(1.0f, 2.0f);
                        }
                    }
                    this.timer += duration;
                } else {
                    if (randomize) {
                        delay += this.delayRandom.sample(0.0f, 2.0f, 5.0, now, random);
                    }
                    if (this.haveState && (!waitDamage || this.sampleCount == 0) && weaponAllowed) {
                        this.timer += delay;
                        this.phase = 1;
                    }
                }
            }
        }
    }

    public static interface Action {
        public void apply(boolean var1);
    }
}
