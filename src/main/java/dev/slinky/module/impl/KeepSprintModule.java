package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;

public strictfp final class KeepSprintModule
extends EvidenceModule {
    private final State state = new State();
    private final RecoveredRandom random;

    public KeepSprintModule() {
        this(RecoveredRandom.SHARED);
    }

    public KeepSprintModule(RecoveredRandom random) {
        super("keepsprint", "Keep Sprint", ModuleCategory.COMBAT);
        this.random = random;
    }

    @Override
    public boolean listens(int type) {
        return type == 14 || type == 15 || type == 17;
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        if (event.type == 17) {
            if (this.state.finish() && context.player() != null) {
                context.player().func_70031_b(true);
            }
        } else if (event.active) {
            if (event.type == 14) {
                boolean accept = context.inputReady() && context.player().func_70051_ag() && this.random.chance(this.number("chance"));
                this.state.sample(true, accept, accept ? context.player().field_70159_w : 0.0, accept ? context.player().field_70181_x : 0.0, accept ? context.player().field_70179_y : 0.0);
            } else if (event.type == 15 && this.state.armed && context.player() != null) {
                if (this.flag("require_on_ground") && !context.player().field_70122_E) {
                    return;
                }
                if (context.player().field_70173_aa != context.player().func_142013_aG()) {
                    return;
                }
                if (!this.state.applyReductionPolicy(this.flag("allow_reduce"), event.reducing, this.number("motion_mult"))) {
                    return;
                }
                context.player().field_70159_w = this.state.x;
                context.player().field_70181_x = this.state.y;
                context.player().field_70179_y = this.state.z;
            }
        }
    }

    @Override
    protected void onDisable(ClientContext context) {
        this.state.clear();
    }

    @Override
    public void onWorldUnload(ClientContext context) {
        this.state.clear();
    }

    @Override
    public String statusText() {
        if (!this.findSetting("motion_mult").isConfigured()) {
            return null;
        }
        float percent = this.number("motion_mult") * 100.0f;
        return StatusText.number(this.getName(), percent);
    }

    public strictfp static final class State {
        public boolean armed;
        public boolean pending;
        public double x;
        public double y;
        public double z;

        public void sample(boolean active, boolean accept, double x, double y, double z) {
            if (active) {
                this.armed = accept;
                if (accept) {
                    this.x = x;
                    this.y = y;
                    this.z = z;
                }
            }
        }

        public void scale(float factor) {
            this.x *= (double)factor;
            this.z = (double)factor * this.z;
            this.pending = true;
        }

        public boolean applyReductionPolicy(boolean allowReduce, boolean reducing, float factor) {
            if (allowReduce && reducing) {
                return false;
            }
            this.scale(factor);
            return true;
        }

        public boolean finish() {
            boolean result = this.pending;
            this.pending = false;
            return result;
        }

        public void clear() {
            this.pending = false;
            this.armed = false;
            this.z = 0.0;
            this.y = 0.0;
            this.x = 0.0;
        }
    }
}

