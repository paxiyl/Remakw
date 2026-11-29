package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.SemanticEvent;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import net.minecraft.client.settings.KeyBinding;

public final class NoUseDelayModule
extends EvidenceModule {
    private final State state = new State(0);

    public NoUseDelayModule() {
        super("nousedelay", "No Use Delay", ModuleCategory.UTILITY);
    }

    @Override
    public boolean listens(int type) {
        return type == 18;
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        if (!context.inputReady()) {
            this.state.changedSlot(false, 0);
        } else {
            KeyBinding use = context.minecraft().field_71474_y.field_74313_G;
            boolean active = use.func_151470_d();
            if (this.state.changedSlot(true, context.player().field_71071_by.field_70461_c)) {
                KeyState.restore(use);
            }
            if (active && this.state.suppress(true, context.player().func_71052_bv(), this.flag("allow_desync"))) {
                KeyState.set(use, false);
            }
        }
    }

    private void reset(ClientContext context) {
        this.state.clear();
        KeyState.restore(context.minecraft().field_71474_y.field_74313_G);
    }

    @Override
    protected void onDisable(ClientContext context) {
        this.reset(context);
    }

    @Override
    public void onWorldUnload(ClientContext context) {
        this.reset(context);
    }

    public static final class State {
        public int countdown;
        public int lastSlot;

        public State(int initialSlot) {
            this.lastSlot = initialSlot;
        }

        public boolean changedSlot(boolean ready, int selected) {
            if (!ready) {
                this.countdown = 0;
                return false;
            }
            if (selected == this.lastSlot) {
                return false;
            }
            this.lastSlot = selected;
            this.countdown = 0;
            return true;
        }

        public boolean suppress(boolean activeSnapshot, int useCount, boolean allowDesync) {
            if (!activeSnapshot) {
                return false;
            }
            if (this.countdown <= 0) {
                this.countdown = useCount;
                return false;
            }
            --this.countdown;
            return this.countdown == 0 || useCount == 0 && allowDesync;
        }

        public void clear() {
            this.countdown = 0;
        }
    }
}

