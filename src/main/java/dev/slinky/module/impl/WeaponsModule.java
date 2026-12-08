package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.ItemPolicyService;
import dev.slinky.client.SemanticEvent;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.setting.StringListSetting;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.entity.player.InventoryPlayer;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.nbt.NBTTagList;

public final class WeaponsModule
extends EvidenceModule {
    private final Cache cache = new Cache(0, false, 0);

    public WeaponsModule() {
        super("weapons", "Weapons", ModuleCategory.COMBAT);
        this.itemPolicy("extra_items");
    }

    @Override
    public boolean listens(int type) {
        return type == 26;
    }

    public boolean sticksEnabled() {
        return ItemPolicyService.contains(this.names("extra_items"), 280);
    }

    public void setSticksEnabled(boolean enabled) {
        ArrayList<String> items = new ArrayList<String>(this.names("extra_items"));
        items.removeIf(name -> ItemPolicyService.identifier(name) == 280);
        if (enabled) {
            items.add(ItemPolicyService.name(280));
        }
        ((StringListSetting)this.findSetting("extra_items")).set(items);
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        if (event.type == 26) {
            ((StringListSetting)this.findSetting("extra_items")).set(Collections.emptyList());
        }
    }

    public boolean isAllowed(ItemStack stack, int selectedSlot) {
        if (stack == null) {
            return this.flag("fist");
        }
        int groups = WeaponsModule.enchantmentGroups(stack);
        return this.selectedSetting(selectedSlot) || this.groupAllowed(groups) || this.itemAllowed(stack.func_77973_b());
    }

    private boolean selectedSetting(int selected) {
        if (selected >= 0 && selected < 9) {
            return this.flag(Integer.toString(selected + 1));
        }
        switch (selected) {
            case -1: {
                return this.flag("fist");
            }
            default: {
                throw new IllegalArgumentException("Slot outside recovered setting records: " + selected);
            }
            case 9: {
                return this.flag("enchant_sharpness");
            }
            case 10: {
                return this.flag("enchant_knockback");
            }
            case 11: {
                return this.flag("enchant_fire_aspect");
            }
            case 12: {
                return this.flag("axes");
            }
            case 13: 
        }
        return this.flag("swords");
    }

    private boolean groupAllowed(int groups) {
        return (groups & 1) != 0 && this.flag("enchant_sharpness") || (groups & 2) != 0 && this.flag("enchant_knockback") || Integer.compareUnsigned(groups, 4) >= 0 && this.flag("enchant_fire_aspect");
    }

    private boolean itemAllowed(Item item) {
        return WeaponsModule.allowedIdentifier(item == null ? null : Integer.valueOf(Item.func_150891_b((Item)item)), this.flag("fist"), this.flag("swords"), this.flag("axes"), this.names("extra_items"));
    }

    public static boolean allowedIdentifier(Integer identifier, boolean fist, boolean swords, boolean axes, List<String> extraItems) {
        if (identifier == null) {
            return fist;
        }
        int id = identifier;
        int bit = id - 258;
        if (Integer.compareUnsigned(bit, 29) < 0) {
            if ((33834496 >>> bit & 1) != 0) {
                return swords;
            }
            if ((0x10222001 >>> bit & 1) != 0) {
                return axes;
            }
        }
        return id == 0 ? fist : ItemPolicyService.contains(extraItems, id);
    }

    public int firstAllowedSlot(InventoryPlayer inventory) {
        for (int slot = 0; slot < 9; ++slot) {
            if (this.flag(Integer.toString(slot + 1))) {
                return slot;
            }
            ItemStack stack = inventory.func_70301_a(slot);
            if (stack == null || !this.groupAllowed(WeaponsModule.enchantmentGroups(stack)) && !this.itemAllowed(stack.func_77973_b())) continue;
            return slot;
        }
        return -1;
    }

    public boolean isWeapon(EntityPlayer player) {
        if (player == null) {
            return false;
        }
        this.updateCache(player);
        return this.cache.allowed;
    }

    public int classificationFlags(EntityPlayer player) {
        if (player == null) {
            return 0;
        }
        this.updateCache(player);
        return this.cache.groups;
    }

    private void updateCache(final EntityPlayer player) {
        this.cache.update(player.field_70173_aa, new Classification(){
            private ItemStack stack;

            @Override
            public int groups() {
                this.stack = player.field_71071_by.func_70301_a(player.field_71071_by.field_70461_c);
                return this.stack == null ? 0 : WeaponsModule.enchantmentGroups(this.stack);
            }

            @Override
            public boolean allowed(int groups) {
                return this.stack == null ? WeaponsModule.this.flag("fist") : WeaponsModule.this.selectedSetting(player.field_71071_by.field_70461_c) || WeaponsModule.this.groupAllowed(groups) || WeaponsModule.this.itemAllowed(this.stack.func_77973_b());
            }
        });
    }

    public static int enchantmentGroups(ItemStack stack) {
        NBTTagList tags = stack.func_77986_q();
        if (tags == null) {
            return 0;
        }
        int groups = 0;
        for (int index = 0; index < tags.func_74745_c(); ++index) {
            groups |= WeaponsModule.enchantmentGroup(tags.func_150305_b(index).func_74765_d("id") & 0xFFFF);
        }
        return groups;
    }

    public static int enchantmentGroup(int unsignedShort) {
        switch (unsignedShort & 0xFFFF) {
            case 16: {
                return 1;
            }
            default: {
                return 0;
            }
            case 19: {
                return 2;
            }
            case 20: 
        }
        return 4;
    }

    public static interface Classification {
        public int groups();

        public boolean allowed(int var1);
    }

    public static final class Cache {
        public int key;
        public int groups;
        public boolean allowed;

        public Cache(int key, boolean allowed, int groups) {
            this.key = key;
            this.allowed = allowed;
            this.groups = groups;
        }

        public void update(int counter, Classification classification) {
            if (counter != this.key) {
                this.key = counter;
                this.groups = 0;
                this.groups = classification.groups();
                this.allowed = classification.allowed(this.groups);
            }
        }
    }
}

