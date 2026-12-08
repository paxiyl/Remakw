package dev.slinky.client.render;

import com.google.gson.JsonArray;
import dev.slinky.module.EvidenceCatalog;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import dev.slinky.setting.Setting;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

public final class GuiAppearance {
    public static final String[] TABS = new String[]{"Combat", "Move", "Visual", "Block", "Utility", "Profiles", "Scripts"};
    private static final int[] CATEGORIES = new int[]{0, 1, 2, 3, 4, 5, 6};

    public static int category(int tab) {
        return CATEGORIES[tab];
    }

    public static int tab(int category) {
        for (int i = 0; i < CATEGORIES.length; ++i) {
            if (CATEGORIES[i] != category) continue;
            return i;
        }
        return GuiAppearance.tab(4);
    }

    public static boolean includes(int page, int category) {
        return page == category;
    }

    public static List<Module> entries(ModuleManager manager, int page) {
        ArrayList<Module> entries = new ArrayList<Module>();
        for (Module module : page == 6 ? manager.scripts() : manager.all()) {
            if (!GuiAppearance.includes(page, module.metadataCategory())) continue;
            entries.add(module);
        }
        Collections.sort(entries, Comparator.comparing(Module::getName, String.CASE_INSENSITIVE_ORDER));
        return entries;
    }

    public static boolean expandable(Module module) {
        if (module instanceof dev.slinky.script.ScriptCardModule) {
            return ((dev.slinky.script.ScriptCardModule)module).hasControls();
        }
        return !module.getSettings().isEmpty();
    }

    public static String description(Module module) {
        if (module instanceof dev.slinky.script.ScriptCardModule) {
            return ((dev.slinky.script.ScriptCardModule)module).subtitle();
        }
        JsonArray observations = EvidenceCatalog.module(module.getName()).getAsJsonArray("descriptor_observations");
        if (observations.size() > 0) {
            com.google.gson.JsonElement text = observations.get(0).getAsJsonObject().get("description");
            if (text != null && !text.isJsonNull()) {
                return text.getAsString();
            }
        }
        String fallback = module.getDescription();
        return fallback == null ? "" : fallback;
    }

    public static void configureMissing(Module gui) {
        if (gui != null) {
            boolean fresh = true;
            for (Setting<?> setting : gui.getSettings()) {
                fresh &= !setting.isConfigured();
            }
            if (fresh && gui.getBinding() == 0) {
                gui.setBinding(99);
            }
            GuiAppearance.configure(gui, "scale", "Medium (100%)");
            GuiAppearance.configure(gui, "accent_color", "1.0,0.35,0.0");
            GuiAppearance.configure(gui, "allow_input", "false");
            GuiAppearance.configure(gui, "compact", "false");
            GuiAppearance.configure(gui, "wide", "false");
        }
    }

    private static void configure(Module gui, String key, String value) {
        Setting<?> setting = gui.findSetting(key);
        if (!setting.isConfigured()) {
            setting.parseAndSet(value);
            setting.saveCurrent();
        }
    }

    private GuiAppearance() {
    }
}

