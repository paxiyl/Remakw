package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.SemanticEvent;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;

public final class SprintModule
extends EvidenceModule {
    private boolean lastState;

    public SprintModule() {
        super("sprint", "Sprint", ModuleCategory.MOVEMENT);
    }

    @Override
    public boolean listens(int type) {
        return type == 17 || type == 21;
    }

    @Override
    public strictfp void onEvent(ClientContext context, SemanticEvent event) {
        if (event.type == 17) {
            boolean active = context.minecraft().field_71462_r == null || this.flag("while_in_gui");
            KeyState.set(context.minecraft().field_71474_y.field_151444_V, active);
            if (context.player() != null) {
                if (!active) {
                    if (this.lastState) {
                        context.player().func_70031_b(false);
                    }
                    return;
                }
                if (context.player().func_70051_ag()) {
                    context.player().func_70031_b(true);
                }
            }
            this.lastState = active;
        } else if (context.ready()) {
            if (event.forward == 0.0f && event.sideways == 0.0f) {
                return;
            }
            boolean using = context.player().func_71039_bw();
            if (using && !this.flag("while_using_item")) {
                return;
            }
            if (event.forward < 0.0f ? !this.flag("while_backwards") : (event.forward == 0.0f && event.sideways != 0.0f ? !this.flag("while_sideways") : !using)) {
                return;
            }
            event.factor = (float)((double)event.factor * 1.3);
            context.player().func_70031_b(true);
        }
    }

    private void restore(ClientContext context) {
        KeyState.restore(context.minecraft().field_71474_y.field_151444_V);
        this.lastState = false;
    }

    @Override
    protected void onDisable(ClientContext context) {
        this.restore(context);
    }

    @Override
    public void onWorldUnload(ClientContext context) {
        this.restore(context);
    }
}

