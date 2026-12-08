package dev.slinky.client.action;

import dev.slinky.client.ClientContext;
import dev.slinky.client.inventory.InventoryActions;
import dev.slinky.inject.ReflectionHelper;
import java.lang.reflect.Field;
import java.util.Objects;
import net.minecraft.block.Block;
import net.minecraft.client.gui.inventory.GuiContainer;
import net.minecraft.client.settings.KeyBinding;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.inventory.Slot;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.util.BlockPos;
import net.minecraft.util.EnumFacing;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;
import net.minecraft.world.IBlockAccess;
import org.lwjgl.input.Keyboard;
import org.lwjgl.input.Mouse;

public final class ActionAccess {
    private static final Field PRESSES = ReflectionHelper.findField(KeyBinding.class, "pressTime", "field_151474_i");
    private static final Field HOVER = ReflectionHelper.findField(GuiContainer.class, "theSlot", "field_147006_u");
    private static final Field USE_COUNT = ReflectionHelper.findField(EntityPlayer.class, "itemInUseCount", "field_71072_f");
    private static volatile MouseHost mouse = new MouseHost(){

        @Override
        public boolean physical(int button) {
            return Mouse.isButtonDown((int)(button == 1 ? 0 : 1));
        }

        @Override
        public boolean shift() {
            return Keyboard.isKeyDown((int)42) || Keyboard.isKeyDown((int)54);
        }

        @Override
        public void emit(ClientContext c, int button, boolean down) {
            if (c.minecraft().field_71462_r instanceof GuiContainer) {
                GuiContainer screen;
                Slot slot;
                if (down && (slot = ActionAccess.hovered(screen = (GuiContainer)c.minecraft().field_71462_r)) != null) {
                    InventoryActions.click(screen, slot.field_75222_d, button == 1 ? 0 : 1, this.shift() ? 1 : 0);
                }
            } else {
                int code = button == 1 ? -100 : -99;
                KeyBinding.func_74510_a((int)code, (boolean)down);
                if (down) {
                    KeyBinding.func_74507_a((int)code);
                }
            }
        }
    };

    private ActionAccess() {
    }

    public static int presses(KeyBinding key) {
        try {
            return PRESSES.getInt(key);
        }
        catch (IllegalAccessException var2) {
            throw new IllegalStateException(var2);
        }
    }

    public static void increment(KeyBinding key) {
        InventoryActions.pressCount(key, ActionAccess.presses(key) + 1);
    }

    public static Slot hovered(GuiContainer screen) {
        try {
            return (Slot)HOVER.get(screen);
        }
        catch (IllegalAccessException var2) {
            throw new IllegalStateException(var2);
        }
    }

    public static void useCount(EntityPlayer p, int value) {
        try {
            USE_COUNT.setInt(p, value);
        }
        catch (IllegalAccessException var3) {
            throw new IllegalStateException(var3);
        }
    }

    public static boolean canBlock(ItemStack stack) {
        int id = InventoryActions.type(stack) - 267;
        return Integer.compareUnsigned(id, 16) <= 0 && (66083 >>> (id & 0x1F) & 1) != 0;
    }

    public static boolean isBlock(ItemStack stack) {
        if (stack == null) {
            return false;
        }
        Item item = stack.func_77973_b();
        if (item == null) {
            return false;
        }
        Block block = Block.func_149634_a((Item)item);
        return block != null && Block.func_149682_b((Block)block) != 0;
    }

    public static boolean registeredAir(IBlockAccess world, BlockPos position) {
        return Block.func_149682_b((Block)world.func_180495_p(position).func_177230_c()) == 0;
    }

    public static Vec3 adjacentPosition(MovingObjectPosition hit) {
        BlockPos block = hit.func_178782_a();
        double x = block.func_177958_n();
        double y = block.func_177956_o();
        double z = block.func_177952_p();
        EnumFacing face = hit.field_178784_b;
        return new Vec3(x + (double)face.func_82601_c(), y + (double)face.func_96559_d(), (double)face.func_82599_e() + z);
    }

    public static int hitKind(MovingObjectPosition hit) {
        return hit != null && hit.field_72313_a != MovingObjectPosition.MovingObjectType.MISS ? (hit.field_72313_a == MovingObjectPosition.MovingObjectType.BLOCK ? 1 : 2) : 0;
    }

    public static MouseHost mouse() {
        return mouse;
    }

    public static MouseHost bindMouse(MouseHost endpoint) {
        MouseHost previous = mouse;
        mouse = Objects.requireNonNull(endpoint);
        return previous;
    }

    public static interface MouseHost {
        public boolean physical(int var1);

        public boolean shift();

        public void emit(ClientContext var1, int var2, boolean var3);
    }
}

