package dev.slinky.client;

import dev.slinky.client.ClientContext;
import org.lwjgl.input.Mouse;

public final class AttackInput {
    private AttackInput() {
    }

    public static int button(int attackCode) {
        return attackCode == -99 ? 1 : 0;
    }

    public static boolean pressed(ClientContext context) {
        return Mouse.isButtonDown((int)AttackInput.button(context.minecraft().field_71474_y.field_74312_F.func_151463_i()));
    }
}

