package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.client.action.ActionAccess;
import dev.slinky.client.hook.GameHooks;
import dev.slinky.client.numeric.DoubleNumeric;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.impl.WeaponsModule;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.util.BlockPos;
import net.minecraft.world.IBlockAccess;

public strictfp final class HitSelectModule
extends EvidenceModule {
    private final State state = new State();
    private final WeaponsModule weapons;

    public HitSelectModule(WeaponsModule weapons) {
        super("hitselect", "Hit Select", ModuleCategory.COMBAT);
        this.weapons = weapons;
    }

    private Input input(final ClientContext c) {
        return new Input(){

            @Override
            public boolean ready() {
                return c.inputReady();
            }

            @Override
            public int hurt() {
                return c.player().field_70737_aN;
            }

            @Override
            public boolean sprint() {
                return c.player().func_70051_ag();
            }

            @Override
            public boolean weapon() {
                return HitSelectModule.this.weapons.isWeapon((EntityPlayer)c.player());
            }

            @Override
            public int hitKind() {
                return ActionAccess.hitKind(c.minecraft().field_71476_x);
            }

            @Override
            public boolean hasHit() {
                return c.minecraft().field_71476_x != null;
            }

            @Override
            public boolean hitEntity() {
                return c.minecraft().field_71476_x != null && c.minecraft().field_71476_x.field_72308_g != null;
            }

            @Override
            public boolean ground() {
                return c.player().field_70122_E;
            }

            @Override
            public double vertical() {
                return c.player().field_70181_x;
            }

            @Override
            public float fallDistance() {
                return c.player().field_70143_R;
            }

            @Override
            public boolean feetAir() { // checks the block at head height: a solid block there means the player cannot jump
                return ActionAccess.registeredAir((IBlockAccess)c.world(), new BlockPos(DoubleNumeric.floor(c.player().field_70165_t), DoubleNumeric.floor(c.player().field_70163_u + (double)c.player().func_70047_e()), DoubleNumeric.floor(c.player().field_70161_v)));
            }

            @Override
            public boolean using() {
                return c.player().func_71039_bw();
            }

            @Override
            public void swing() {
                GameHooks.baseSwing(c.player());
            }

            @Override
            public boolean target() {
                return GameHooks.target() != null;
            }

            @Override
            public int targetId() {
                return GameHooks.target().func_145782_y();
            }

            @Override
            public int pingTicks() {
                if (c.minecraft().func_147114_u() == null || c.player() == null) {
                    return 0;
                }
                net.minecraft.client.network.NetworkPlayerInfo info = c.minecraft().func_147114_u().func_175102_a(c.player().func_110124_au());
                return info == null ? 0 : Math.max(0, Math.min(3, info.func_178853_c() / 66));
            }

            @Override
            public int targetResistance() {
                return c.minecraft().field_71476_x != null && c.minecraft().field_71476_x.field_72308_g instanceof EntityLivingBase ? ((EntityLivingBase)c.minecraft().field_71476_x.field_72308_g).field_70172_ad : 0;
            }

            @Override
            public int targetHurt() {
                return GameHooks.target().field_70737_aN;
            }

            @Override
            public int ticks() {
                return c.player().field_70173_aa;
            }

            @Override
            public int attackerTime() {
                return c.player().func_142013_aG();
            }
        };
    }

    @Override
    public boolean listens(int type) {
        return type == 0 || type == 14 || type == 17 || type == 26;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == 26) {
            this.state.clear();
        } else if (!c.ready()) {
            this.state.clear();
        } else {
            Input i = this.input(c);
            if (e.type == 0) {
                this.state.tick(i);
            } else if (e.type == 17) {
                this.state.history(i, this.flag("use_server_time"));
            } else if (e.type == 14 && e.active && this.state.filter(i, e.reducing, this.choice("mode"), this.flag("require_sprint"), this.flag("require_weapon"), this.number("cancel_rate_air"), this.number("pause_dur"), this.number("wait_for_damage_dur"), this.number("trades_delay"), this.flag("use_server_time"), this.flag("crits_allow_reduce"), this.flag("require_damage"), this.number("cancel_rate"), this.flag("fake_swing"), this.flag("iframe_guard"), this.flag("ping_comp"), (int)this.number("hit_window"), this.number("human_error"), RecoveredRandom.SHARED)) {
                e.cancelled = true;
            }
        }
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.state.clear();
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.state.clear();
    }

    @Override
    public String statusText() {
        if (!this.findSetting("mode").isConfigured()) {
            return null;
        }
        int index = this.choice("mode");
        return StatusText.label(this.getName(), index);
    }

    public strictfp static final class State {
        public int unhurt;
        public int targetHistory;
        public int consecutive;
        public int previousTarget;
        public boolean ready;
        public boolean cancel;
        public boolean newHurtWindow;
        private int lastResistance;
        private boolean mistake;
        private int earlyBy;

        public void tick(Input i) {
            this.ready = false;
            this.unhurt = i.ready() && i.hurt() == 0 ? this.unhurt + 1 : 0;
        }

        public void history(Input i, boolean server) {
            if (!server) {
                int id = i.target() ? i.targetId() : 0;
                if (id == this.previousTarget) {
                    if (this.targetHistory < 1000000) {
                        ++this.targetHistory;
                    }
                } else {
                    this.previousTarget = id;
                    this.targetHistory = 1001;
                }
                // Every tick, so an attack inside the last ten ticks restarts the counter too
                // (an early return here used to skip this check for ten ticks after each attack).
                if (i.ticks() == i.attackerTime()) {
                    this.targetHistory = 0;
                }
            } else if (i.target() && i.targetHurt() == 10) {
                this.targetHistory = 0;
                this.newHurtWindow = true;
            } else if (this.targetHistory < 1000000) {
                ++this.targetHistory;
            }
        }

        private static int rounded(float value, RecoveredRandom r) {
            long whole = !Double.isNaN(value) && !((double)value >= 9.223372036854776E18) && !((double)value < -9.223372036854776E18) ? (long)value : Long.MIN_VALUE;
            float fraction = value - (float)Integer.toUnsignedLong((int)whole);
            return (int)whole + (r.chance(fraction) ? 1 : 0);
        }

        public boolean filter(Input i, boolean reducing, int mode, boolean requireSprint, boolean requireWeapon, float airRate, float pause, float waitDamage, float trades, boolean server, boolean allowReduce, boolean requireDamage, float combatRate, boolean fakeSwing, boolean iframeGuard, boolean pingComp, int window, RecoveredRandom r) {
            return this.filter(i, reducing, mode, requireSprint, requireWeapon, airRate, pause, waitDamage, trades, server, allowReduce, requireDamage, combatRate, fakeSwing, iframeGuard, pingComp, window, 0.0f, r);
        }

        /**
         * @param humanError share of the target's invulnerability windows in which one click goes out one or two ticks before the
         *                   guard opens, like a player who cannot see the hurt time and clicks by feel. Such a click costs nothing
         *                   against an invulnerable target, it only breaks the machine-perfect phase of the hits.
         */
        public boolean filter(Input i, boolean reducing, int mode, boolean requireSprint, boolean requireWeapon, float airRate, float pause, float waitDamage, float trades, boolean server, boolean allowReduce, boolean requireDamage, float combatRate, boolean fakeSwing, boolean iframeGuard, boolean pingComp, int window, float humanError, RecoveredRandom r) {
            if (!this.ready) {
                String why = null;
                boolean decision;
                if (!(requireSprint && !i.sprint() || requireWeapon && !i.weapon() || i.hitKind() == 1)) {
                    // The hurt time seen here is one trip behind the server and the attack needs a trip back: with
                    // compensation the guard opens that many ticks early so the hit lands as the invulnerability ends.
                    int lead = pingComp ? i.pingTicks() : 0;
                    int guardAt = 20 - Math.max(3, Math.min(10, window)) + lead; // client hurtResistantTime counts down from 20
                    boolean clickedEarly = false;
                    if (iframeGuard && i.hitKind() == 2 && i.hitEntity()) {
                        int resistance = i.targetResistance();
                        if (resistance > this.lastResistance) { // a new invulnerability window has begun: decide how this fight window goes
                            this.mistake = humanError > 0.0f && r.chance(humanError);
                            this.earlyBy = 1 + (r.chance(0.5f) ? 1 : 0);
                        }
                        this.lastResistance = resistance;
                        clickedEarly = this.mistake && resistance <= guardAt + this.earlyBy;
                    }
                    if (iframeGuard && i.hitKind() == 2 && i.hitEntity() && i.targetResistance() > guardAt && !clickedEarly) {
                        why = "target invulnerable";
                        // In 1.8 a target keeps invulnerability frames while hurtResistantTime is above 10: a hit now
                        // deals no knockback (at most the damage difference) and still costs the attacker's sprint.
                        decision = true;
                    } else if (i.hasHit() && i.hitKind() == 0 && r.chance(airRate)) {
                        why = "missed swing";
                        decision = true;
                    } else {
                        int threshold = State.rounded(pause, r);
                        boolean ground = i.ground();
                        boolean rising = (!ground || i.vertical() > 0.0) && reducing;
                        boolean missing = i.hitKind() != 2 || !i.hitEntity();
                        boolean early = false;
                        decision = false;
                        if (mode == 0) {
                            if (rising) {
                                early = true;
                            } else {
                                if (Integer.compareUnsigned(this.targetHistory, 15) < 0) {
                                    this.consecutive = 0;
                                } else if (!missing && Integer.compareUnsigned(++this.consecutive, State.rounded(waitDamage, r)) <= 0) {
                                    decision = true;
                                    early = true;
                                }
                                if (!early) {
                                    if (Integer.compareUnsigned(this.unhurt, 9) <= 0) {
                                        threshold += State.rounded(trades, r);
                                    }
                                    if (this.newHurtWindow) {
                                        this.newHurtWindow = false;
                                        early = true;
                                    }
                                }
                            }
                        } else if (mode == 1) {
                            boolean descending;
                            boolean outside = Integer.compareUnsigned(this.targetHistory - 9, -7) < 0 || server;
                            boolean bl = descending = !ground && i.fallDistance() > 0.0f;
                            if (!(descending && outside || rising && (!outside || allowReduce) || !i.feetAir())) {
                                if (!(ground || descending || requireDamage && i.hurt() == 0)) {
                                    decision = true;
                                    early = true;
                                }
                            } else {
                                early = true;
                            }
                        } else {
                            early = true;
                        }
                        if (!early) {
                            decision = Integer.compareUnsigned(threshold, this.targetHistory + 1) > 0 && r.chance(combatRate);
                        }
                    }
                } else {
                    decision = false;
                }
                Stats.note(decision ? (why != null ? why : "mode logic") : "allowed", i.hitKind() == 2 && i.hitEntity() ? i.targetResistance() : -1, 20 - Math.max(3, Math.min(10, window)) + (pingComp ? i.pingTicks() : 0), mode);
                this.cancel = decision;
                this.ready = true;
            }
            if (this.cancel && fakeSwing && !i.using()) {
                i.swing();
            }
            return this.cancel;
        }

        public void clear() {
            this.previousTarget = 0;
            this.consecutive = 0;
            this.targetHistory = 0;
            this.unhurt = 0;
            this.newHurtWindow = false;
            this.lastResistance = 0;
            this.mistake = false;
            this.cancel = false;
            this.ready = false;
        }
    }

    /** What the last attacks did and why: print it with /slinky hitselect after a fight to see what the module decided. */
    public static final class Stats {
        private static final String[] LAST = new String[10];
        private static int next;
        private static int allowed;
        private static int guard;
        private static int air;
        private static int logic;

        public static synchronized void note(String result, int resistance, int threshold, int mode) {
            if (result.equals("allowed")) {
                ++allowed;
            } else if (result.equals("target invulnerable")) {
                ++guard;
            } else if (result.equals("missed swing")) {
                ++air;
            } else {
                ++logic;
            }
            LAST[next] = result + (resistance >= 0 ? ", target i-frames " + resistance + " (hits allowed at " + threshold + " or lower)" : ", nothing to hit") + ", mode " + mode;
            next = (next + 1) % LAST.length;
        }

        public static synchronized java.util.List<String> report() {
            java.util.ArrayList<String> lines = new java.util.ArrayList<String>();
            lines.add("Hit Select: " + allowed + " attacks allowed, " + guard + " held back (target invulnerable), " + logic + " held back (mode logic), " + air + " missed swings cancelled");
            for (int k = 0; k < LAST.length; ++k) {
                String line = LAST[(next + k) % LAST.length];
                if (line != null) {
                    lines.add("  " + line);
                }
            }
            return lines;
        }

        public static synchronized void clear() {
            java.util.Arrays.fill(LAST, null);
            next = 0;
            allowed = 0;
            guard = 0;
            air = 0;
            logic = 0;
        }
    }

    public static interface Input {
        public boolean ready();

        public int hurt();

        public boolean sprint();

        public boolean weapon();

        public boolean hasHit();

        public int hitKind();

        public boolean hitEntity();

        public boolean ground();

        public double vertical();

        public float fallDistance();

        public boolean feetAir();

        public boolean using();

        public void swing();

        public int targetId();

        public int pingTicks();

        public int targetResistance();

        public int targetHurt();

        public boolean target();

        public int ticks();

        public int attackerTime();
    }
}

