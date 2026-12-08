package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.client.action.ActionAccess;
import dev.slinky.client.action.ActionConstants;
import dev.slinky.client.inventory.InventoryActions;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.BlockPos;
import net.minecraft.util.MovingObjectPosition;

public strictfp final class FastPlaceModule
extends EvidenceModule {
    private final State state = new State();

    public FastPlaceModule() {
        super("fastplace", "Fast Place", ModuleCategory.UTILITY);
    }

    @Override
    public boolean listens(int type) {
        return type == 0 || type == 26;
    }

    @Override
    public void onEvent(final ClientContext c, SemanticEvent e) {
        if (e.type == 26) {
            this.state.clear();
        } else {
            this.state.update(new Input(){

                @Override
                public boolean ready() {
                    return c.inputReady();
                }

                @Override
                public boolean physical() {
                    return KeyState.physical(c.minecraft().field_71474_y.field_74313_G);
                }

                @Override
                public int presses() {
                    return ActionAccess.presses(c.minecraft().field_71474_y.field_74313_G);
                }

                @Override
                public boolean block() {
                    return ActionAccess.isBlock(c.player().func_70694_bm());
                }

                @Override
                public int itemType() {
                    return InventoryActions.type(c.player().func_70694_bm());
                }

                @Override
                public MovingObjectPosition hit() {
                    return c.minecraft().field_71476_x;
                }

                @Override
                public AxisAlignedBB playerBox() {
                    return c.player().func_174813_aQ();
                }

                @Override
                public void press() {
                    ActionAccess.increment(c.minecraft().field_71474_y.field_74313_G);
                }
            }, this.number("max_cps"), this.number("activate_delay"), RecoveredRandom.SHARED, RecoveredRandom.now());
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
        return !this.findSetting("max_cps").isConfigured() ? null : StatusText.number(this.getName(), this.number("max_cps"));
    }

    public strictfp static final class State {
        public float timer;
        public boolean previouslyPressed;
        public int activationCountdown;
        private final RecoveredRandom.Smooth gate = new RecoveredRandom.Smooth();

        public void update(Input access, float cps, float activationDelay, RecoveredRandom random, double now) {
            if (!Float.isNaN(this.timer) && this.timer > 0.0f) {
                this.timer += ActionConstants.f(1379560);
                if (!Float.isNaN(this.timer) && this.timer > 0.0f) {
                    return;
                }
            }
            if (access.ready()) {
                boolean pressed = access.physical();
                boolean previous = this.previouslyPressed;
                this.previouslyPressed = pressed;
                if (!pressed) {
                    this.activationCountdown = RecoveredMath.truncateInt(activationDelay);
                } else if (this.activationCountdown >= 1) {
                    --this.activationCountdown;
                } else if (access.presses() <= 0 && !Float.isNaN(this.timer) && !(this.timer > 0.0f)) {
                    boolean phase = !previous;
                    do {
                        this.timer = (float)((double)this.timer + ActionConstants.d(1379568) / (double)cps);
                        if (!phase && access.block()) {
                            boolean useGate;
                            MovingObjectPosition hit = access.hit();
                            boolean bl = useGate = hit == null || ActionAccess.hitKind(hit) != 1;
                            if (!useGate && access.itemType() != 65) {
                                BlockPos adjacent = hit.func_178782_a().func_177972_a(hit.field_178784_b);
                                double extent = ActionConstants.d(1379576);
                                AxisAlignedBB placed = new AxisAlignedBB((double)adjacent.func_177958_n(), (double)adjacent.func_177956_o(), (double)adjacent.func_177952_p(), (double)adjacent.func_177958_n() + extent, (double)adjacent.func_177956_o() + extent, (double)adjacent.func_177952_p() + extent);
                                useGate = placed.func_72326_a(access.playerBox());
                            }
                            if (!useGate || this.gate.gate(ActionConstants.f(1379584), ActionConstants.f(1379588), ActionConstants.d(1379568), now, random)) {
                                access.press();
                            }
                        }
                        phase = false;
                    } while (!Float.isNaN(this.timer) && this.timer <= 0.0f);
                }
            }
        }

        public void clear() {
            this.timer = 0.0f;
            this.previouslyPressed = false;
            this.activationCountdown = 0;
        }
    }

    public static interface Input {
        public boolean ready();

        public boolean physical();

        public int presses();

        public boolean block();

        public int itemType();

        public MovingObjectPosition hit();

        public AxisAlignedBB playerBox();

        public void press();
    }
}

