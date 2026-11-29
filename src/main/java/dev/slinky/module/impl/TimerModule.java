package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.MinecraftFields;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import net.minecraft.client.Minecraft;
import org.lwjgl.input.Mouse;

public strictfp final class TimerModule
extends EvidenceModule {
    public TimerModule() {
        super("timer", "Timer", ModuleCategory.UTILITY);
    }

    @Override
    public boolean listens(int type) {
        return type == 1;
    }

    public static float select(float speed, boolean requireMouse, boolean pressed, boolean requireFalling, boolean onGround, double motionY, boolean requireDamage, boolean ready, int hurtTime) {
        if (requireMouse && !pressed) {
            return 1.0f;
        }
        if (!requireFalling || !onGround && !(motionY >= 0.0)) {
            return !requireDamage || ready && hurtTime != 0 ? speed : 1.0f;
        }
        return 1.0f;
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        float selected;
        boolean ready = context.ready();
        boolean pressed = !this.flag("require_mouse") || Mouse.isButtonDown((int)(context.minecraft().field_71474_y.field_74312_F.func_151463_i() == -99 ? 1 : 0));
        MinecraftFields.timer((Minecraft)context.minecraft()).field_74278_d = selected = TimerModule.select(this.number("speed"), this.flag("require_mouse"), pressed, this.flag("require_falling"), !ready || context.player().field_70122_E, ready ? context.player().field_70181_x : 0.0, this.flag("require_damage"), context.inputReady(), ready ? context.player().field_70737_aN : 0);
    }

    @Override
    protected void onDisable(ClientContext context) {
        this.reset(context);
    }

    @Override
    public void onWorldUnload(ClientContext context) {
        this.reset(context);
    }

    private void reset(ClientContext context) {
        MinecraftFields.timer((Minecraft)context.minecraft()).field_74278_d = 1.0f;
    }

    @Override
    public String statusText() {
        return !this.findSetting("speed").isConfigured() ? null : StatusText.number(this.getName(), this.number("speed"));
    }
}

