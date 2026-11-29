package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.MinecraftFields;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import net.minecraft.client.multiplayer.PlayerControllerMP;

public strictfp final class FastMineModule
extends EvidenceModule {
    private final State state = new State();

    public FastMineModule() {
        super("fastmine", "Fast Mine", ModuleCategory.WORLD);
    }

    @Override
    public boolean listens(int type) {
        return type == 0 || type == 18;
    }

    public static float acceleratedProgress(float progress, float speed) {
        float firstArgument = 1.0f / progress;
        float secondArgument = (float)(1.0 / (double)speed / (double)progress);
        long first = RecoveredMath.truncateLong(RecoveredMath.ceiling(firstArgument));
        long second = RecoveredMath.truncateLong(RecoveredMath.ceiling(secondArgument));
        long steps = first - second + 1L & 0xFFFFFFFFL;
        return (float)steps * progress;
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        float progress;
        PlayerControllerMP controller = context.minecraft().field_71442_b;
        if (event.type == 0) {
            if (controller == null) {
                this.state.update(false, 0, 0.0f, 0.0f, false);
                return;
            }
            int before = MinecraftFields.blockHitDelay(controller);
            int after = this.state.update(true, before, MinecraftFields.blockDamage(controller), this.number("break_delay"), this.flag("decr_block_hit_delay"));
            if (after != before) {
                MinecraftFields.setBlockHitDelay(controller, after);
            }
        } else if (controller != null && (progress = MinecraftFields.blockDamage(controller)) != 0.0f && this.state.savedProgress == 0.0f) {
            MinecraftFields.setBlockDamage(controller, FastMineModule.acceleratedProgress(progress, this.number("speed")));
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
        return !this.findSetting("speed").isConfigured() ? null : StatusText.number(this.getName(), this.number("speed"));
    }

    public strictfp static final class State {
        public int lastDelay;
        public float savedProgress;

        public int update(boolean controllerPresent, int current, float progress, float limit, boolean decrement) {
            int result = current;
            if (controllerPresent) {
                this.savedProgress = progress;
                if ((float)current > limit) {
                    result = RecoveredMath.truncateInt(limit);
                } else if (current > 0 && decrement && current == this.lastDelay) {
                    result = current - 1;
                }
            }
            this.lastDelay = controllerPresent ? current : 0;
            return result;
        }

        public void clear() {
            this.lastDelay = 0;
            this.savedProgress = 0.0f;
        }
    }
}

