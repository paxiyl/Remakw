package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.inventory.InventoryActions;
import dev.slinky.client.inventory.RefillSelection;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.ModuleManager;
import java.util.Arrays;
import net.minecraft.client.gui.GuiScreen;
import net.minecraft.client.gui.inventory.GuiContainer;
import net.minecraft.client.gui.inventory.GuiInventory;
import net.minecraft.item.ItemStack;

public strictfp final class RefillModule
extends EvidenceModule {
    private final State state = new State();
    private final ModuleManager modules;
    private final RecoveredRandom.Smooth openRandom = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Smooth closeRandom = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Smooth speedRandom = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Smooth speedGate = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Smooth alternateGate = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Smooth emptyGate = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Smooth secondGate = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Gaussian wave = new RecoveredRandom.Gaussian();

    public RefillModule(ModuleManager modules) {
        super("refill", "Refill", ModuleCategory.UTILITY);
        this.modules = modules;
    }

    @Override
    public boolean listens(int type) {
        return type == 5 || type == 25;
    }

    @Override
    protected void onEnable(ClientContext c) {
        this.state.phase = 0;
    }

    private static double subtractDelay(float setting, float sample) {
        double extra = (double)setting - (double)sample;
        return extra > 0.0 ? extra : 0.0;
    }

    @Override
    public void onEvent(final ClientContext c, SemanticEvent e) {
        Access access;
        if (e.type == 25 && this.state.tick(access = new Access(){

            @Override
            public boolean screen() {
                return c.minecraft().field_71462_r != null;
            }

            @Override
            public boolean inventoryScreen() {
                return c.minecraft().field_71462_r instanceof GuiInventory;
            }

            @Override
            public boolean player() {
                return c.player() != null;
            }

            @Override
            public int type(int slot) {
                return InventoryActions.type(c.player().field_71071_by.func_70301_a(slot));
            }

            @Override
            public int damage(int slot) {
                ItemStack s = c.player().field_71071_by.func_70301_a(slot);
                return s == null ? 0 : s.func_77952_i();
            }

            @Override
            public void open() {
                InventoryActions.press(c.minecraft().field_71474_y.field_151445_Q);
            }

            @Override
            public void click(int slot, int button) {
                InventoryActions.click((GuiContainer)((GuiInventory)c.minecraft().field_71462_r), slot, button, 1);
            }

            @Override
            public void finish() {
                RefillModule.this.modules.requestEnabled(RefillModule.this, false);
                GuiScreen screen = c.minecraft().field_71462_r;
                if (screen != null) {
                    InventoryActions.escape(screen);
                }
            }
        }, new Policy(), this.flag("refill_soup"), this.flag("refill_potion"), this.flag("refill_potion_non_health"), this.number("delay_after_open"), this.number("delay_before_close"), this.number("speed"), this.flag("smart_speed"), this.choice("simulate_button"))) {
            e.cancelled = true;
        }
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.state.clear();
    }

    public strictfp static final class State {
        public final byte[] mask = new byte[27];
        public int phase;
        public int previous;
        public int selected;
        public int alternate;
        public float timer;
        public float angle;

        public boolean tick(Access a, RandomPolicy random, boolean soups, boolean pots, boolean nonHealth, float openDelay, float closeDelay, float speed, boolean smart, int simulate) {
            boolean cancel;
            boolean bl = cancel = this.phase != 0;
            if (!cancel || a.screen() && a.inventoryScreen()) {
                if (this.timer > 0.0f) {
                    this.timer += -1.0f;
                    return cancel;
                }
                if (!(this.timer <= 0.0f)) {
                    return cancel;
                }
                int incomingButton = 0;
                while (this.phase != 4) {
                    int empty = 9;
                    if (a.player()) {
                        for (empty = 0; empty < 9 && a.type(empty) != 0; ++empty) {
                        }
                    }
                    if (!a.player() || empty == 9) {
                        this.timer = (float)((double)this.timer + random.closeDelay(closeDelay));
                        this.phase = 4;
                        if (!(this.timer <= 0.0f)) {
                            return cancel;
                        }
                        a.finish();
                        return cancel;
                    }
                    switch (this.phase) {
                        case 0: {
                            this.phase = 1;
                            if (a.screen()) {
                                return cancel;
                            }
                            for (int slot = 0; slot < 27; ++slot) {
                                this.mask[slot] = (byte)RefillSelection.classify(a.type(slot + 9), a.damage(slot + 9), soups, pots, nonHealth);
                            }
                            RefillSelection.Result candidate = RefillSelection.choose(this.mask, this.previous, this.angle, random);
                            this.angle = candidate.bearing;
                            if (candidate.slot == -1) {
                                a.finish();
                                return cancel;
                            }
                            a.open();
                            return cancel;
                        }
                        case 1: {
                            this.previous = RecoveredMath.truncateInt(random.index());
                            this.angle = random.angle();
                            this.phase = 2;
                            this.timer = (float)((double)this.timer + random.openDelay(openDelay));
                            break;
                        }
                        case 2: {
                            RefillSelection.Result result = RefillSelection.choose(this.mask, this.previous, this.angle, random);
                            this.selected = result.slot;
                            this.angle = result.bearing;
                            if (this.selected == -1) {
                                this.timer = (float)((double)this.timer + random.closeDelay(closeDelay));
                                this.phase = 4;
                                return cancel;
                            }
                            float multiplier = random.multiplier(speed);
                            float distance = smart ? result.score : 1.0f;
                            this.timer += distance / multiplier;
                            this.previous = this.selected;
                            this.phase = 3;
                            break;
                        }
                        case 3: {
                            int button = simulate;
                            if (simulate >= 2) {
                                if (simulate == 2) {
                                    button = this.alternate;
                                    if (random.alternate()) {
                                        this.alternate = this.alternate == 0 ? 1 : 0;
                                    }
                                } else {
                                    button = incomingButton;
                                }
                            }
                            a.click(this.selected + 9, button);
                            this.mask[this.selected] = 0;
                            this.phase = 2;
                            incomingButton = button;
                            break;
                        }
                        default: {
                            throw new IllegalStateException("Invalid refill phase");
                        }
                    }
                    if (this.timer <= 0.0f) continue;
                    return cancel;
                }
                a.finish();
                return cancel;
            }
            a.finish();
            return false;
        }

        public void clear() {
            this.phase = 0;
            this.previous = 0;
            this.selected = 0;
            this.alternate = 0;
            this.timer = 0.0f;
            this.angle = 0.0f;
            Arrays.fill(this.mask, (byte)0);
        }
    }

    public static interface RandomPolicy
    extends RefillSelection.Gates {
        public float index();

        public float angle();

        public double openDelay(float var1);

        public double closeDelay(float var1);

        public float multiplier(float var1);

        public boolean alternate();
    }

    private strictfp final class Policy
    implements RandomPolicy {
        private final double now = RecoveredRandom.now();
        private final RecoveredRandom r = RecoveredRandom.SHARED;

        private Policy() {
        }

        @Override
        public boolean skipEmpty() {
            return this.r.chance(0.5f);
        }

        @Override
        public boolean chooseEmpty() {
            return RefillModule.this.emptyGate.gate(0.05f, 0.1f, 20.0, this.now, this.r);
        }

        @Override
        public boolean chooseSecond() {
            return RefillModule.this.secondGate.gate(0.05f, 0.1f, 10.0, this.now, this.r);
        }

        @Override
        public float index() {
            return this.r.interval(0.0f, 27.0f);
        }

        @Override
        public float angle() {
            return this.r.interval(0.0f, (float)Math.PI);
        }

        @Override
        public double openDelay(float setting) {
            return RefillModule.subtractDelay(setting, RefillModule.this.openRandom.sample(0.0f, 2.0f, 30.0, this.now, this.r));
        }

        @Override
        public double closeDelay(float setting) {
            return RefillModule.subtractDelay(setting, RefillModule.this.closeRandom.sample(0.0f, 2.0f, 30.0, this.now, this.r));
        }

        @Override
        public float multiplier(float speed) {
            float result = RefillModule.this.speedRandom.sample(0.8f, 1.2f, 30.0, this.now, this.r) * speed;
            double factor = (double)RefillModule.this.wave.sample(this.r) * 0.3;
            result = (float)((double)result * (factor += 1.0));
            if (RefillModule.this.speedGate.gate(0.04f, 0.08f, 30.0, this.now, this.r)) {
                result /= this.r.interval(1.4f, 1.8f);
            }
            return result;
        }

        @Override
        public boolean alternate() {
            return RefillModule.this.alternateGate.gate(0.9f, 1.0f, 10.0, this.now, this.r);
        }
    }

    public static interface Access {
        public boolean screen();

        public boolean inventoryScreen();

        public boolean player();

        public int type(int var1);

        public int damage(int var1);

        public void open();

        public void click(int var1, int var2);

        public void finish();
    }
}

