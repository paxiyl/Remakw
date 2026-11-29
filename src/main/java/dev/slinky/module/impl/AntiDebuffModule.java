package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.MinecraftFields;
import dev.slinky.client.SemanticEvent;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import net.minecraft.potion.Potion;
import net.minecraft.potion.PotionEffect;

public final class AntiDebuffModule
extends EvidenceModule {
    public AntiDebuffModule() {
        super("antidebuff", "Anti Debuff", ModuleCategory.RENDER);
    }

    @Override
    public boolean listens(int type) {
        return type == 18;
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        if (context.ready()) {
            PotionEffect effect;
            if (this.flag("blindness") && (effect = context.player().func_70660_b(Potion.field_76440_q)) != null) {
                MinecraftFields.setPotionDuration(effect, 0);
            }
            if (this.flag("nausea")) {
                context.player().field_71086_bY = 0.0f;
                context.player().field_71080_cy = 0.0f;
            }
        }
    }
}

