package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import net.minecraft.item.ItemBlock;

public final class SafeWalkModule
extends EvidenceModule {
    private boolean allowed;

    public SafeWalkModule() {
        super("safewalk", "Safe Walk", ModuleCategory.WORLD);
    }

    @Override
    public boolean listens(int type) {
        return type == 0;
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        if (context.inputReady()) {
            if (!(this.flag("require_looking_down") && 65.0f > context.player().field_70125_A || this.flag("require_not_forward") && context.player().field_70701_bs > 0.0f || this.flag("require_holding_blocks") && (context.player().func_70694_bm() == null || !(context.player().func_70694_bm().func_77973_b() instanceof ItemBlock)))) {
                this.allowed = true;
                float factor = this.number("motion_multiplier");
                if (context.player().field_70122_E && factor != 1.0f) {
                    context.player().field_70159_w *= (double)factor;
                    context.player().field_70179_y = (double)factor * context.player().field_70179_y;
                }
            } else {
                this.allowed = false;
            }
        }
    }

    public boolean allowed() {
        return this.isEnabled() && this.allowed;
    }

    @Override
    protected void onDisable(ClientContext context) {
        this.allowed = false;
    }

    @Override
    public void onWorldUnload(ClientContext context) {
        this.allowed = false;
    }
}

