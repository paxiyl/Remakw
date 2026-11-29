package dev.slinky.client;

import dev.slinky.client.GuiModuleList;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import dev.slinky.setting.Setting;
import java.io.IOException;
import java.util.List;
import net.minecraft.client.gui.GuiButton;
import net.minecraft.client.gui.GuiScreen;
import net.minecraft.client.gui.GuiTextField;

public final class GuiModuleSettings
extends GuiScreen {
    private final ModuleManager modules;
    private final Module module;
    private GuiTextField value;
    private int page;
    private int selected = -1;
    private String message = "";

    public GuiModuleSettings(ModuleManager modules, Module module) {
        this.modules = modules;
        this.module = module;
    }

    public void func_73866_w_() {
        this.field_146292_n.clear();
        List<Setting<?>> visible = this.module.visibleSettings();
        int rows = Math.max(1, (this.field_146295_m - 120) / 24);
        this.page = Math.max(0, Math.min(this.page, Math.max(0, (visible.size() - 1) / rows)));
        for (int i = this.page * rows; i < Math.min(visible.size(), (this.page + 1) * rows); ++i) {
            Setting<?> setting = visible.get(i);
            this.field_146292_n.add(new GuiButton(100 + i, this.field_146294_l / 2 - 170, 35 + (i - this.page * rows) * 24, 340, 20, setting.getLabel() + " = " + (setting.isConfigured() ? setting.format() : "Choose a value")));
        }
        this.value = new GuiTextField(1, this.field_146289_q, this.field_146294_l / 2 - 170, this.field_146295_m - 64, 270, 20);
        this.value.func_146203_f(8192);
        if (this.selected >= 0 && this.selected < visible.size()) {
            this.value.func_146180_a(visible.get(this.selected).format());
        }
        this.field_146292_n.add(new GuiButton(1, this.field_146294_l / 2 + 104, this.field_146295_m - 65, 65, 20, "Save"));
        this.field_146292_n.add(new GuiButton(2, this.field_146294_l / 2 - 170, this.field_146295_m - 36, 60, 20, "Back"));
        this.field_146292_n.add(new GuiButton(3, this.field_146294_l / 2 + 40, this.field_146295_m - 36, 60, 20, "Previous"));
        this.field_146292_n.add(new GuiButton(4, this.field_146294_l / 2 + 110, this.field_146295_m - 36, 60, 20, "Next"));
    }

    protected void func_146284_a(GuiButton button) {
        if (button.field_146127_k >= 100) {
            this.selected = button.field_146127_k - 100;
            this.value.func_146180_a(this.module.visibleSettings().get(this.selected).format());
            this.value.func_146195_b(true);
        } else if (button.field_146127_k == 1 && this.selected >= 0) {
            try {
                Setting<?> edited = this.module.visibleSettings().get(this.selected);
                edited.parseAndSet(this.value.func_146179_b());
                this.module.afterSettingControl(edited.getKey(), this.modules.context());
                this.modules.persist();
                this.message = "Saved";
                this.func_73866_w_();
                this.modules.configurationSession().controlChanged();
            }
            catch (IllegalArgumentException var3) {
                this.message = var3.getMessage();
            }
        } else if (button.field_146127_k == 2) {
            this.field_146297_k.func_147108_a((GuiScreen)new GuiModuleList(this.modules));
        } else if (button.field_146127_k == 3) {
            --this.page;
            this.selected = -1;
            this.func_73866_w_();
        } else if (button.field_146127_k == 4) {
            ++this.page;
            this.selected = -1;
            this.func_73866_w_();
        }
    }

    protected void func_73869_a(char character, int key) {
        if (!this.value.func_146201_a(character, key)) {
            super.func_73869_a(character, key);
        }
    }

    protected void func_73864_a(int x, int y, int button) {
        super.func_73864_a(x, y, button);
        this.value.func_146192_a(x, y, button);
    }

    public void func_73863_a(int x, int y, float partial) {
        this.func_146276_q_();
        this.func_73732_a(this.field_146289_q, this.module.getName(), this.field_146294_l / 2, 12, 0xFFFFFF);
        List<Setting<?>> visible = this.module.visibleSettings();
        boolean changed = false;
        for (GuiButton button : this.field_146292_n) {
            button.func_146112_a(this.field_146297_k, x, y);
            if (button.field_146127_k < 100 || button.field_146127_k - 100 >= visible.size()) continue;
            changed = this.module.afterSettingControl(visible.get(button.field_146127_k - 100).getKey(), this.modules.context()) || changed;
        }
        if (changed) {
            this.modules.persist();
            for (GuiButton buttonx : this.field_146292_n) {
                if (buttonx.field_146127_k < 100 || buttonx.field_146127_k - 100 >= visible.size()) continue;
                Setting<?> setting = visible.get(buttonx.field_146127_k - 100);
                buttonx.field_146126_j = setting.getLabel() + " = " + (setting.isConfigured() ? setting.format() : "Choose a value");
            }
        }
        this.value.func_146194_f();
        this.func_73731_b(this.field_146289_q, this.message, 12, this.field_146295_m - 90, 0xFFFFFF);
    }

    public boolean func_73868_f() {
        return false;
    }
}

