package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.MinecraftFields;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.client.action.ActionAccess;
import dev.slinky.client.action.ActionConstants;
import dev.slinky.client.hook.GameHooks;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.impl.WeaponsModule;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.inventory.GuiContainer;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.inventory.Slot;

public strictfp final class AutoClickerModule
extends EvidenceModule {
    private final State state = new State();
    private final WeaponsModule weapons;
    private final ModuleManager modules;

    public AutoClickerModule(ModuleManager modules, WeaponsModule weapons) {
        super("autoclicker", "Auto Clicker", ModuleCategory.COMBAT);
        this.modules = modules;
        this.weapons = weapons;
    }

    private Settings settings() {
        Settings s = new Settings();
        s.pattern = this.choice("pattern");
        s.cps = this.number("target_cps");
        s.randomize = this.flag("randomize_cps");
        s.exhaust = this.flag("exhaust");
        s.blockBreak = this.flag("allow_block_break");
        s.inventory = this.flag("allow_inventory");
        s.inventoryRandomize = this.flag("inventory_randomize");
        s.weapon = this.flag("require_weapon");
        s.notUsing = this.flag("require_not_using_item");
        return s;
    }

    private Input input(final ClientContext c) {
        return new Input(){

            @Override
            public boolean ready() {
                return c.inputReady();
            }

            @Override
            public boolean hardware(int button) {
                return ActionAccess.mouse().physical(button);
            }

            @Override
            public boolean menu() {
                return c.minecraft().field_71462_r != null;
            }

            @Override
            public boolean inventoryPrimary() {
                return this.hardware(1) && (!((AutoClickerModule)AutoClickerModule.this).state.modifier || ((AutoClickerModule)AutoClickerModule.this).state.secondary);
            }

            @Override
            public boolean shift() {
                return ActionAccess.mouse().shift();
            }

            private Slot hovered() {
                return c.minecraft().field_71462_r instanceof GuiContainer ? ActionAccess.hovered((GuiContainer)c.minecraft().field_71462_r) : null;
            }

            @Override
            public int slot() {
                Slot slot = this.hovered();
                return slot == null ? -1 : slot.field_75222_d;
            }

            @Override
            public boolean cursorStack() {
                return c.player() == null || c.player().field_71071_by.func_70445_o() != null;
            }

            @Override
            public boolean slotStack() {
                Slot slot = this.hovered();
                return slot != null && slot.func_75216_d();
            }

            @Override
            public boolean weapon() {
                return AutoClickerModule.this.weapons.isWeapon((EntityPlayer)c.player());
            }

            @Override
            public boolean using() {
                return c.player().func_71039_bw();
            }

            @Override
            public float yaw() {
                return c.player().field_70177_z;
            }

            @Override
            public float pitch() {
                return c.player().field_70125_A;
            }

            @Override
            public boolean target() {
                return GameHooks.target() != null;
            }

            @Override
            public double targetDistance() {
                return GameHooks.targetDistanceSquared();
            }

            @Override
            public void emit(int button, boolean down) {
                ActionAccess.mouse().emit(c, button, down);
            }
        };
    }

    @Override
    public boolean listens(int type) {
        return type == 0 || type == 1 || type == 17 || type == 26;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        Input i = this.input(c);
        if (e.type == 26) {
            this.state.clear(i);
        } else if (e.type == 0) {
            boolean bl = this.state.secondary = c.minecraft().field_71474_y.field_74312_F.func_151463_i() == -99;
            if (c.inputReady()) {
                this.state.previousYaw = c.player().field_70177_z;
                this.state.previousPitch = c.player().field_70125_A;
                Module delay = this.modules.find("nohitdelay");
                if (delay == null || !delay.isEnabled()) {
                    MinecraftFields.setLeftClickCounter(c.minecraft(), 0);
                }
            }
        } else if (e.type == 17) {
            if (c.inputReady()) {
                this.state.hitKind = ActionAccess.hitKind(c.minecraft().field_71476_x);
            }
        } else {
            this.state.advance(i, this.settings(), MinecraftFields.timer((Minecraft)c.minecraft()).field_74278_d, e.elapsedSeconds, RecoveredRandom.SHARED, RecoveredRandom.now());
        }
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.state.clear(this.input(c));
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.state.clear(this.input(c));
    }

    @Override
    public String statusText() {
        if (!this.findSetting("pattern").isConfigured()) {
            return null;
        }
        int index = this.choice("pattern");
        return StatusText.label(this.getName(), index);
    }

    public strictfp static final class State {
        public double remaining;
        public double previousInterval;
        public int adjustmentCount;
        public int hitKind;
        public int previousSlot = -1;
        public boolean secondary;
        public boolean modifier;
        public boolean inventoryWasPressed;
        public boolean quick;
        public boolean lastAdjusted;
        public float previousYaw;
        public float previousPitch;
        private final RecoveredRandom.Smooth inventoryGate = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth inventoryDelay = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth amplitude = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth slow = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth medium = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth fast = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth quickGate = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth exhaustGate = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth exhaustCount = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Gaussian wave = new RecoveredRandom.Gaussian();
        private final RecoveredRandom.Gaussian exhaustWave = new RecoveredRandom.Gaussian();

        private static float f(int a) {
            return ActionConstants.f(a);
        }

        private static double d(int a) {
            return ActionConstants.d(a);
        }

        private static float sample(RecoveredRandom.Smooth s, int lower, int period, RecoveredRandom r, double now) {
            return s.sample(State.f(lower), State.f(lower + 4), State.d(period), now, r);
        }

        private void cleanup(double idle) {
            this.remaining = idle;
            this.previousSlot = -1;
        }

        public void restore(Input i) {
            if (this.modifier) {
                i.emit(this.secondary ? 0 : 1, i.hardware(this.secondary ? 0 : 1));
            }
            this.modifier = false;
        }

        public void clear(Input i) {
            this.restore(i);
            this.cleanup(0.0);
            this.previousInterval = 0.0;
            this.hitKind = 0;
            this.adjustmentCount = 0;
            this.lastAdjusted = false;
            this.quick = false;
            this.inventoryWasPressed = false;
        }

        public float adjust(float interval, float bias, boolean exhaust, RecoveredRandom r, double now) {
            this.lastAdjusted = false;
            int count = this.adjustmentCount;
            if (count < 1) {
                if (!exhaust || !this.exhaustGate.gate((float)(State.d(1377240) + (double)bias), (float)((double)bias + State.d(1377248)), State.d(1377256), now, r)) {
                    return interval;
                }
                float threshold = r.interval(0.0f, State.f(1377264));
                float first = State.sample(this.exhaustCount, 1377268, 1377280, r, now);
                count = 3;
                if (!(first > threshold)) {
                    count = (State.sample(this.exhaustCount, 1377288, 1377280, r, now) > threshold ? 1 : 0) + 1;
                }
            }
            this.adjustmentCount = count - 1;
            this.lastAdjusted = true;
            double scaled = (double)this.exhaustWave.sample(r) * State.d(1377296);
            double offset = scaled + State.d(1377240);
            return (float)((double)interval + offset);
        }

        private void menu(Input i, Settings s, int physical, int synthetic, RecoveredRandom r, double now) {
            if (synthetic == 1) {
                i.emit(this.secondary ? 0 : 1, (physical & 1) == 0);
                this.modifier = false;
            }
            if (!i.menu()) {
                this.cleanup(State.d(1377072));
            } else {
                boolean primary = i.inventoryPrimary();
                if (primary && this.inventoryWasPressed) {
                    if (s.inventory && i.shift() && i.slot() != -1 && !i.cursorStack() && i.slot() != this.previousSlot) {
                        this.previousSlot = i.slot();
                        if (!i.slotStack() && this.inventoryGate.gate(State.f(1377080), State.f(1377084), State.d(1377088), now, r)) {
                            this.idleMenu(s);
                        } else {
                            i.emit(1, true);
                            if (s.inventoryRandomize) {
                                boolean longer = this.inventoryDelay.gate(State.f(1377104), State.f(1377108), State.d(1377088), now, r);
                                int range = longer ? 1377120 : 1377112;
                                this.remaining = (double)r.interval(State.f(range), State.f(range + 4)) + this.remaining;
                            } else {
                                this.remaining = State.d(1377096) + this.remaining;
                            }
                        }
                    } else {
                        this.idleMenu(s);
                    }
                } else {
                    this.inventoryWasPressed = primary;
                    this.idleMenu(s);
                }
            }
        }

        private void idleMenu(Settings s) {
            this.remaining = State.d(s.inventoryRandomize ? 1377128 : 1377096) + this.remaining;
        }

        public void advance(Input i, Settings s, float timerSpeed, double elapsed, RecoveredRandom r, double now) {
            double next = this.remaining - (double)timerSpeed * elapsed;
            double d = this.remaining = State.d(1377064) > next ? State.d(1377064) : next;
            if (0.0 >= this.remaining) {
                int synthetic;
                boolean hardware = i.hardware(this.secondary ? 0 : 1);
                int physical = (hardware ^ this.modifier ? 1 : 0) | (this.modifier ? 2 : 0);
                int n = synthetic = this.modifier ? 1 : 0;
                while (i.ready()) {
                    boolean reject;
                    if (((physical | synthetic) & 1) == 0) {
                        this.cleanup(State.d(1377072));
                        return;
                    }
                    boolean bl = reject = this.hitKind == 1 && s.blockBreak || s.weapon && !i.weapon() || s.notUsing && (i.using() || (physical & synthetic & 1) != 0);
                    if (reject) {
                        if (synthetic != 1) {
                            this.cleanup(0.0);
                            return;
                        }
                        i.emit(this.secondary ? 0 : 1, (physical & 1) == 0);
                        this.modifier = false;
                        this.cleanup(0.0);
                        return;
                    }
                    if (!s.notUsing && (physical & synthetic & 1) != 0) {
                        i.emit(this.secondary ? 0 : 1, false);
                        this.modifier = false;
                        this.cleanup(0.0);
                        return;
                    }
                    if ((physical & 1) != 0) {
                        i.emit(this.secondary ? 0 : 1, false);
                        this.remaining = this.previousInterval + this.remaining;
                    } else {
                        float interval;
                        i.emit(this.secondary ? 0 : 1, true);
                        float rate = s.cps;
                        if (s.randomize) {
                            float amp = State.sample(this.amplitude, 1377136, 1377144, r, now);
                            float low = State.f(1377152);
                            float high = State.f(1377156);
                            float a = this.slow.sample(low, high, State.d(1377160), now, r);
                            float b = this.medium.sample(low, high, State.d(1377144), now, r);
                            float c = State.sample(this.fast, 1377168, 1377176, r, now);
                            rate *= a + State.f(1377184) + b + c;
                            rate *= this.wave.sample(r) * amp + State.f(1377184);
                        }
                        if (s.pattern == 1 && this.quick) {
                            interval = Float.intBitsToFloat(1013276738);
                            this.quick = false;
                        } else {
                            interval = s.pattern == 1 ? (float)(State.d(1377216) / (double)rate + State.d(1377224)) : State.f(1377188) / rate;
                            float turn = RotationMath.magnitude(i.yaw() - this.previousYaw, i.pitch() - this.previousPitch);
                            float bias = turn / State.f(1377192) + 0.0f;
                            if (!i.target() || i.targetDistance() > State.d(1377200)) {
                                bias = (float)((double)bias + State.d(1377208));
                            }
                            interval = this.adjust(interval, bias, s.exhaust, r, now);
                            if (s.pattern == 1 && !this.lastAdjusted) {
                                boolean gate = this.quickGate.gate(State.f(1377232), State.f(1377236), State.d(1377144), now, r);
                                this.quick = r.chance(gate ? 1.0f : 0.0f);
                            }
                        }
                        this.remaining += (double)interval;
                        this.previousInterval = interval;
                    }
                    physical ^= 1;
                    boolean bl2 = this.modifier = (synthetic ^= 1) != 0;
                    if (0.0 >= this.remaining) continue;
                    return;
                }
                this.menu(i, s, physical, synthetic, r, now);
            }
        }
    }

    public strictfp static final class Settings {
        public int pattern;
        public float cps;
        public boolean randomize;
        public boolean exhaust;
        public boolean blockBreak;
        public boolean inventory;
        public boolean inventoryRandomize;
        public boolean weapon;
        public boolean notUsing;
    }

    public static interface Input {
        public boolean ready();

        public boolean hardware(int var1);

        public boolean menu();

        public boolean inventoryPrimary();

        public boolean shift();

        public int slot();

        public boolean cursorStack();

        public boolean slotStack();

        public boolean weapon();

        public boolean using();

        public float yaw();

        public float pitch();

        public boolean target();

        public double targetDistance();

        public void emit(int var1, boolean var2);
    }
}

