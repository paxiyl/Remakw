package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.inventory.InventoryActions;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.setting.NumberSetting;
import net.minecraft.client.gui.inventory.GuiChest;
import net.minecraft.client.gui.inventory.GuiContainer;
import net.minecraft.item.ItemStack;
import net.minecraft.util.StatCollector;

public strictfp final class ChestStealerModule
extends EvidenceModule {
    private int phase;
    private float remainingDelay;
    private float previousX;
    private float previousY;
    private int scan;

    public ChestStealerModule() {
        super("cheststealer", "Chest Stealer", ModuleCategory.UTILITY);
    }

    public static int compareTitle(String title, String translated) {
        return title.length() != translated.length() ? 0 : title.length() & 0xFFFFFF00 | (title.equals(translated) ? 1 : 0);
    }

    public boolean acceptsTitle(String title) {
        return (ChestStealerModule.compareTitle(title, StatCollector.func_74838_a("container.chest")) & 0xFF) != 0 || (ChestStealerModule.compareTitle(title, StatCollector.func_74838_a("container.chestDouble")) & 0xFF) != 0;
    }

    private boolean titleAccepted(GuiChest screen) {
        if (!this.flag("require_vanilla_title")) {
            return true;
        }
        String title = InventoryActions.chestTitle(screen);
        return title != null && this.acceptsTitle(title);
    }

    public void updateOpenDelay(ClientContext c) {
        if (c.minecraft().field_71462_r instanceof GuiChest && this.titleAccepted((GuiChest)c.minecraft().field_71462_r)) {
            return;
        }
        this.phase = 0;
        this.remainingDelay = this.number("delay_after_open");
        this.remainingDelay = RecoveredRandom.SHARED.interval(1.0f, 1.5f) * this.remainingDelay;
        this.previousX = 4.0f;
        this.previousY = 4.0f;
        this.scan = 0;
    }

    public float remainingDelay() {
        return this.remainingDelay;
    }

    @Override
    public boolean listens(int type) {
        return type == 25;
    }

    private void delay(int slot) {
        float[] grid = InventoryActions.grid(slot);
        float amount = (float)((NumberSetting)this.findSetting("speed")).getMaximum() / this.number("speed");
        float distance = RecoveredMath.floatDistance(grid[0] - this.previousX, grid[1] - this.previousY);
        if (this.flag("smart_speed")) {
            amount *= RotationMath.max(distance * 0.5f, 1.0f);
        }
        this.remainingDelay += amount;
        this.previousX = grid[0];
        this.previousY = grid[1];
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type != 25) {
            return;
        }
        boolean accepted = c.ready() && c.minecraft().field_71462_r instanceof GuiChest && this.titleAccepted((GuiChest)c.minecraft().field_71462_r);
        if (!accepted) {
            this.updateOpenDelay(c);
            return;
        }
        GuiChest screen = (GuiChest)c.minecraft().field_71462_r;
        int size = InventoryActions.chestSize(screen);
        if (size <= 0) {
            return;
        }
        if (this.remainingDelay > 0.0f) {
            this.remainingDelay += -1.0f;
            if (this.remainingDelay > 0.0f) {
                return;
            }
        }
        if (this.phase == 2) {
            e.cancelled = true;
            InventoryActions.escape(screen);
            return;
        }
        while (this.scan < size) {
            ItemStack stack = InventoryActions.chestStack(screen, this.scan);
            if (stack != null) {
                e.cancelled = true;
                InventoryActions.click((GuiContainer)screen, this.scan, 0, 1);
                this.phase = 1;
                this.delay(this.scan);
                return;
            }
            ++this.scan;
        }
        if (this.phase != 2) {
            this.phase = 2;
            this.remainingDelay += this.number("delay_before_close") * RecoveredRandom.SHARED.interval(1.0f, 1.5f);
        }
    }

    @Override
    protected void onEnable(ClientContext c) {
        this.phase = 0;
        this.remainingDelay = 0.0f;
        this.scan = 0;
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.phase = 0;
        this.remainingDelay = 0.0f;
        this.previousX = 0.0f;
        this.previousY = 0.0f;
        this.scan = 0;
    }
}
