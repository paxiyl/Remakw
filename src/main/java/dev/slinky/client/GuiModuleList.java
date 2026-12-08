package dev.slinky.client;

import dev.slinky.client.GuiModuleSettings;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.ModuleManager;
import java.io.IOException;
import java.util.List;
import net.minecraft.client.gui.GuiButton;
import net.minecraft.client.gui.GuiScreen;

public final class GuiModuleList
extends GuiScreen {
    private final ModuleManager modules;
    private ModuleCategory selected = ModuleCategory.COMBAT;

    public GuiModuleList(ModuleManager modules) {
        this.modules = modules;
    }

    public void func_73866_w_() {
        this.field_146292_n.clear();
        int categoryWidth = Math.max(62, this.field_146294_l / ModuleCategory.values().length);
        int categoryId = 1000;
        for (ModuleCategory category : ModuleCategory.values()) {
            this.field_146292_n.add(new GuiButton(categoryId++, category.ordinal() * categoryWidth, 20, categoryWidth, 20, category.getDisplayName()));
        }
        List<Module> visible = this.modules.inCategory(this.selected);
        int y = 58;
        for (int index = 0; index < visible.size(); ++index) {
            Module module = visible.get(index);
            String state = module.isEnabled() ? "ON  " : "OFF ";
            this.field_146292_n.add(new GuiButton(2000 + index, this.field_146294_l / 2 - 120, y, 240, 20, state + module.getName()));
            y += 24;
        }
    }

    protected void func_146284_a(GuiButton button) {
        if (button.field_146127_k >= 1000 && button.field_146127_k < 1000 + ModuleCategory.values().length) {
            this.selected = ModuleCategory.values()[button.field_146127_k - 1000];
            this.func_73866_w_();
        } else if (button.field_146127_k >= 2000) {
            List<Module> visible = this.modules.inCategory(this.selected);
            int index = button.field_146127_k - 2000;
            if (index >= 0 && index < visible.size()) {
                try {
                    this.modules.toggle(visible.get(index));
                }
                catch (IllegalArgumentException var5) {
                    this.field_146297_k.func_147108_a((GuiScreen)new GuiModuleSettings(this.modules, visible.get(index)));
                    return;
                }
                this.func_73866_w_();
            }
        }
    }

    public void func_73863_a(int mouseX, int mouseY, float partialTicks) {
        this.func_146276_q_();
        this.func_73732_a(this.field_146289_q, "Slinky Remake 1.8.9", this.field_146294_l / 2, 6, 0xFFFFFF);
        super.func_73863_a(mouseX, mouseY, partialTicks);
        this.func_73732_a(this.field_146289_q, "Right-click a module to edit its settings", this.field_146294_l / 2, this.field_146295_m - 18, 0xA0A0A0);
    }

    public boolean func_73868_f() {
        return false;
    }

    protected void func_73864_a(int x, int y, int button) {
        if (button == 1) {
            for (GuiButton entry : this.field_146292_n) {
                if (entry.field_146127_k < 2000 || !entry.func_146116_c(this.field_146297_k, x, y)) continue;
                int index = entry.field_146127_k - 2000;
                this.field_146297_k.func_147108_a((GuiScreen)new GuiModuleSettings(this.modules, this.modules.inCategory(this.selected).get(index)));
                return;
            }
        }
        super.func_73864_a(x, y, button);
    }
}

