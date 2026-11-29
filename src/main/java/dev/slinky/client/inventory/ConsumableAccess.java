package dev.slinky.client.inventory;

import dev.slinky.client.ClientContext;
import dev.slinky.client.ModuleActionService;
import dev.slinky.client.inventory.InventoryActions;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import net.minecraft.entity.player.InventoryPlayer;
import net.minecraft.item.ItemStack;

public interface ConsumableAccess {
    public boolean ready();

    public float health();

    public float maximumHealth();

    public boolean usingItem();

    public int current();

    public int type(int var1);

    public int damage(int var1);

    public void remember();

    public void select(int var1);

    public void use();

    public void drop();

    public boolean claim();

    public void release();

    public void disable();

    public static final class Live
    implements ConsumableAccess {
        private final Module module;
        private final ModuleManager manager;
        private InventoryPlayer savedInventory;
        private int savedSlot;
        public ClientContext context;

        public Live(Module module, ModuleManager manager) {
            this.module = module;
            this.manager = manager;
        }

        @Override
        public boolean ready() {
            return this.context.inputReady();
        }

        @Override
        public float health() {
            return this.context.player().func_110143_aJ();
        }

        @Override
        public float maximumHealth() {
            return this.context.player().func_110138_aP();
        }

        @Override
        public boolean usingItem() {
            return this.context.player().func_71039_bw();
        }

        @Override
        public int current() {
            return this.context.player().field_71071_by.field_70461_c;
        }

        @Override
        public int type(int slot) {
            return InventoryActions.type(this.context.player().field_71071_by.func_70301_a(slot));
        }

        @Override
        public int damage(int slot) {
            ItemStack s = this.context.player().field_71071_by.func_70301_a(slot);
            return s == null ? 0 : s.func_77952_i();
        }

        @Override
        public void remember() {
            this.savedInventory = this.context.player().field_71071_by;
            this.savedSlot = this.savedInventory.field_70461_c;
        }

        @Override
        public void select(int slot) {
            this.context.player().field_71071_by.field_70461_c = slot;
            if (this.context.player().field_71071_by == this.savedInventory && slot == this.savedSlot) {
                this.savedInventory = null;
            }
        }

        @Override
        public void use() {
            InventoryActions.press(this.context.minecraft().field_71474_y.field_74313_G);
        }

        @Override
        public void drop() {
            InventoryActions.press(this.context.minecraft().field_71474_y.field_74316_C);
        }

        @Override
        public boolean claim() {
            return ModuleActionService.claim(this.module);
        }

        @Override
        public void release() {
            ModuleActionService.release(this.module);
        }

        @Override
        public void disable() {
            this.manager.requestEnabled(this.module, false);
        }

        public void cleanup() {
            if (this.savedInventory != null) {
                this.savedInventory.field_70461_c = this.savedSlot;
                this.savedInventory = null;
            }
            this.release();
            this.context = null;
        }

        public void forget() {
            this.savedInventory = null;
        }
    }
}

