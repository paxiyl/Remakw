package dev.slinky.client;

import dev.slinky.inject.ReflectionHelper;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiChat;
import net.minecraft.client.gui.GuiScreen;
import net.minecraft.client.gui.GuiTextField;

public final class GuiMenuCommand {
    public static boolean matches(String text) {
        return text != null && text.trim().equals("!gui");
    }

    public static boolean handle(GuiScreen screen, int key, boolean pressed, ModuleManager modules) {
        if (screen instanceof GuiChat && pressed && (key == 28 || key == 156)) {
            GuiTextField input = (GuiTextField)ReflectionHelper.getPrivateValue(GuiChat.class, (GuiChat)screen, "inputField", "field_146415_a");
            if (!GuiMenuCommand.matches(input.func_146179_b())) {
                return false;
            }
            Module gui = modules.find("GUI");
            if (gui == null) {
                return false;
            }
            Minecraft.func_71410_x().func_147108_a(null);
            modules.requestEnabled(gui, true);
            return true;
        }
        return false;
    }

    private GuiMenuCommand() {
    }
}

