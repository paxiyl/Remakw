package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.action.ActionAccess;
import dev.slinky.client.action.ActionConstants;
import dev.slinky.client.numeric.DoubleNumeric;
import dev.slinky.client.placement.PlacementSelection;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.BlockPos;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;
import net.minecraft.world.IBlockAccess;

public strictfp final class BridgeAssistModule
extends EvidenceModule {
    private final State state = new State();

    public BridgeAssistModule() {
        super("bridgeassist", "Bridge Assist", ModuleCategory.UTILITY);
    }

    private Settings settings() {
        Settings s = new Settings();
        s.requireSneak = this.flag("require_sneak");
        s.down = this.flag("require_looking_down");
        s.notForward = this.flag("require_not_forward");
        s.holding = this.flag("require_holding_blocks");
        s.jump = this.flag("sneak_on_jump");
        s.randomize = this.flag("randomize");
        s.avoidDouble = this.flag("avoid_double_sneak");
        s.edge = this.number("edge_offset");
        s.unsneak = this.number("unsneak_delay");
        s.select = this.choice("select_blocks");
        return s;
    }

    private Input input(final ClientContext c) {
        return new Input(){

            @Override
            public boolean ready() {
                return c.inputReady();
            }

            @Override
            public boolean physicalSneak() {
                return KeyState.physical(c.minecraft().field_71474_y.field_74311_E);
            }

            @Override
            public boolean sneak() {
                return c.minecraft().field_71474_y.field_74311_E.func_151470_d();
            }

            @Override
            public boolean ground() {
                return c.player().field_70122_E;
            }

            @Override
            public boolean block() {
                return ActionAccess.isBlock(c.player().func_70694_bm());
            }

            @Override
            public float pitch() {
                return c.player().field_70125_A;
            }

            @Override
            public float yaw() {
                return c.player().field_70177_z;
            }

            @Override
            public float forward() {
                return c.player().field_70701_bs;
            }

            @Override
            public double vertical() {
                return c.player().field_70181_x;
            }

            @Override
            public AxisAlignedBB box() {
                return c.player().func_174813_aQ();
            }

            @Override
            public double[] velocity() {
                return new double[]{c.player().field_70159_w, c.player().field_70181_x, c.player().field_70179_y};
            }

            @Override
            public boolean backward() {
                return c.minecraft().field_71474_y.field_74368_y.func_151470_d();
            }

            @Override
            public boolean forwardKey() {
                return c.minecraft().field_71474_y.field_74351_w.func_151470_d();
            }

            @Override
            public boolean left() {
                return c.minecraft().field_71474_y.field_74370_x.func_151470_d();
            }

            @Override
            public boolean right() {
                return c.minecraft().field_71474_y.field_74366_z.func_151470_d();
            }

            @Override
            public float speed() {
                return c.player().func_70689_ay();
            }

            @Override
            public boolean air(int x, int y, int z) {
                return ActionAccess.registeredAir((IBlockAccess)c.world(), new BlockPos(x, y, z));
            }

            @Override
            public void sneak(boolean v) {
                KeyState.set(c.minecraft().field_71474_y.field_74311_E, v);
            }

            @Override
            public void restore() {
                KeyState.restore(c.minecraft().field_71474_y.field_74311_E);
            }

            @Override
            public MovingObjectPosition hit() {
                return c.minecraft().field_71476_x;
            }

            @Override
            public Vec3 position() {
                return new Vec3(c.player().field_70165_t, c.player().field_70163_u, c.player().field_70161_v);
            }
        };
    }

    @Override
    public boolean listens(int type) {
        return type == 5 || type == 14 || type == 17 || type == 18 || type == 26;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        Input i = this.input(c);
        if (e.type != 26 && (e.type != 5 || e.module != this || e.enabled)) {
            if (e.type == 17) {
                this.state.update(i, this.settings(), RecoveredRandom.SHARED, RecoveredRandom.now());
            } else if (e.type == 14 && !e.active && c.ready() && this.state.filter(i)) {
                e.cancelled = true;
            } else if (e.type == 18 && this.state.actionGate) {
                PlacementSelection.select(c, (Object)this, this.choice("select_blocks") == 2, false);
            }
        } else {
            this.state.clear(i);
            PlacementSelection.release(this);
        }
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.state.clear(this.input(c));
        PlacementSelection.release(this);
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.onDisable(c);
    }

    public strictfp static final class State {
        public boolean owned;
        public boolean inputGate;
        public boolean actionGate;
        public int cooldown;
        public int grace;
        public float countdown;
        private final RecoveredRandom.Smooth edge = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth unsneak = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth extra = new RecoveredRandom.Smooth();

        public boolean footprintAir(Input i, Settings s, RecoveredRandom r, double now) {
            float sideways;
            float forward;
            AxisAlignedBB b = i.box();
            double baseX = (b.field_72340_a + b.field_72336_d) * ActionConstants.d(1378288);
            double baseY = b.field_72338_b + ActionConstants.d(1378296);
            double baseZ = (b.field_72339_c + b.field_72334_f) * ActionConstants.d(1378288);
            double radius = s.edge;
            if (s.randomize && 0.0 > (radius -= (double)this.edge.sample(0.0f, ActionConstants.f(1378304), ActionConstants.d(1378312), now, r))) {
                radius = 0.0;
            }
            float f = forward = i.backward() ? ActionConstants.f(1378320) : 0.0f;
            if (i.forwardKey()) {
                forward += ActionConstants.f(1378324);
            }
            float f2 = sideways = i.left() ? ActionConstants.f(1378320) : 0.0f;
            if (i.right()) {
                sideways += ActionConstants.f(1378324);
            }
            double[] generated = RotationMath.movement(i.yaw(), forward, sideways, i.speed());
            double[] velocity = i.velocity();
            double x = baseX + (velocity[0] + generated[0]);
            double y = baseY + velocity[1] + 0.0;
            double z = baseZ + (velocity[2] + generated[1]);
            int lowX = RecoveredMath.truncateInt(DoubleNumeric.floor(x - radius));
            int lowZ = RecoveredMath.truncateInt(DoubleNumeric.floor(z - radius));
            int iy = RecoveredMath.truncateInt(DoubleNumeric.floor(y));
            int highX = RecoveredMath.truncateInt(DoubleNumeric.floor(x + radius));
            int highZ = RecoveredMath.truncateInt(DoubleNumeric.floor(radius + z));
            return !(!i.air(lowX, iy, lowZ) || lowZ != highZ && !i.air(lowX, iy, highZ) || lowX != highX && (!i.air(highX, iy, lowZ) || lowZ != highZ && !i.air(highX, iy, highZ)));
        }

        public void update(Input i, Settings s, RecoveredRandom r, double now) {
            this.actionGate = false;
            this.inputGate = false;
            if (i.ready()) {
                boolean physical;
                if (this.cooldown > 0) {
                    --this.cooldown;
                }
                if (!(s.requireSneak != (physical = i.physicalSneak()) || s.down && ActionConstants.f(1378240) > i.pitch() || s.notForward && i.forward() > 0.0f)) {
                    boolean bl = this.actionGate = s.select != 0;
                    if (s.holding) {
                        if (i.block()) {
                            this.grace = 2;
                        } else {
                            if (this.grace <= 0) {
                                this.release(i);
                                return;
                            }
                            --this.grace;
                        }
                    }
                    this.owned = true;
                    boolean sneaking = i.sneak();
                    if (sneaking) {
                        boolean countdownNeeded = false;
                        if (s.requireSneak) {
                            if (i.forward() >= 0.0f || this.cooldown <= 0) {
                                this.inputGate = s.avoidDouble;
                                return;
                            }
                        } else if (!(i.ground() || s.jump && !(0.0 > i.vertical()))) {
                            countdownNeeded = true;
                        }
                        if (!countdownNeeded && this.footprintAir(i, s, r, now)) {
                            this.inputGate = s.avoidDouble;
                        } else {
                            this.countdown += ActionConstants.f(1378244);
                            if (this.countdown > 0.0f) {
                                this.inputGate = s.avoidDouble;
                            } else {
                                i.sneak(false);
                                float next = s.unsneak;
                                if (s.randomize) {
                                    next += this.unsneak.sample(ActionConstants.f(1378248), ActionConstants.f(1378252), ActionConstants.d(1378256), now, r);
                                    if (this.extra.gate(ActionConstants.f(1378264), ActionConstants.f(1378268), ActionConstants.d(1378272), now, r)) {
                                        next += r.interval(0.0f, ActionConstants.f(1378280));
                                    }
                                }
                                this.countdown += next;
                            }
                        }
                    } else if ((i.ground() || s.jump && !(0.0 > i.vertical())) && this.footprintAir(i, s, r, now)) {
                        i.sneak(true);
                        this.inputGate = s.avoidDouble;
                    }
                } else {
                    this.release(i);
                }
            }
        }

        public void release(Input i) {
            if (this.owned) {
                i.restore();
            }
            this.owned = false;
        }

        private static double absolute(double v) {
            return Double.longBitsToDouble(Double.doubleToRawLongBits(v) & ActionConstants.longAt(1378192));
        }

        public boolean filter(Input i) {
            if (this.cooldown == 20) {
                return false;
            }
            MovingObjectPosition hit = i.hit();
            boolean cancel = false;
            if (this.inputGate && hit != null && ActionAccess.hitKind(hit) == 1 && hit.field_178784_b.ordinal() >= 2 && i.ground() && i.forwardKey() && !i.left() && !i.right()) {
                float folded = Float.intBitsToFloat(Float.floatToRawIntBits((float)DoubleNumeric.remainder(i.yaw(), ActionConstants.d(1378144))) & ActionConstants.intAt(1378160));
                if (!(ActionConstants.f(1378176) > folded) && !(folded > ActionConstants.f(1378180))) {
                    Vec3 self = i.position();
                    Vec3 point = hit.field_72307_f;
                    double dy = point.field_72448_b - self.field_72448_b;
                    if (!(State.absolute(point.field_72450_a - self.field_72450_a) > ActionConstants.d(1378208) || ActionConstants.d(1378216) > dy || dy > 0.0 || State.absolute(point.field_72449_c - self.field_72449_c) > ActionConstants.d(1378208))) {
                        BlockPos block = hit.func_178782_a().func_177972_a(hit.field_178784_b);
                        double unit = ActionConstants.d(1378208);
                        boolean inside = (double)block.func_177958_n() < self.field_72450_a && self.field_72450_a < (double)block.func_177958_n() + unit && (double)block.func_177952_p() < self.field_72449_c && self.field_72449_c < (double)block.func_177952_p() + unit;
                        double margin = ActionConstants.d(inside ? 1378224 : 1378232);
                        double upper = unit - margin;
                        double rx = State.absolute(DoubleNumeric.remainder(point.field_72450_a, unit));
                        double rz = State.absolute(DoubleNumeric.remainder(point.field_72449_c, unit));
                        boolean bl = cancel = !(upper < rx) && !(rx < margin) || !(upper < rz) && !(rz < margin);
                    }
                }
            }
            if (!cancel && i.block()) {
                this.cooldown = 20;
            }
            return cancel;
        }

        public void clear(Input i) {
            this.release(i);
            this.actionGate = false;
            this.inputGate = false;
            this.grace = 0;
            this.cooldown = 0;
            this.countdown = 0.0f;
        }
    }

    public strictfp static final class Settings {
        public boolean requireSneak;
        public boolean down;
        public boolean notForward;
        public boolean holding;
        public boolean jump;
        public boolean randomize;
        public boolean avoidDouble;
        public float edge;
        public float unsneak;
        public int select;
    }

    public static interface Input {
        public boolean ready();

        public boolean physicalSneak();

        public boolean sneak();

        public boolean ground();

        public boolean block();

        public float pitch();

        public float yaw();

        public float forward();

        public double vertical();

        public AxisAlignedBB box();

        public double[] velocity();

        public boolean backward();

        public boolean forwardKey();

        public boolean left();

        public boolean right();

        public float speed();

        public boolean air(int var1, int var2, int var3);

        public void sneak(boolean var1);

        public void restore();

        public MovingObjectPosition hit();

        public Vec3 position();
    }
}

