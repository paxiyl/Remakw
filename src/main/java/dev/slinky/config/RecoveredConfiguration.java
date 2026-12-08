package dev.slinky.config;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import dev.slinky.client.RecoveredMath;
import dev.slinky.config.SettingCodec;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import dev.slinky.setting.Setting;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

public final class RecoveredConfiguration {
    private RecoveredConfiguration() {
    }

    private static boolean included(Module module, Scope scope) {
        boolean global = (module.descriptorFlags() & 0x10) != 0;
        return global == (scope == Scope.GLOBAL);
    }

    public static JsonObject serialize(ModuleManager manager, Scope scope, Iterable<ProfileBinding> profileBindings) {
        JsonObject root = new JsonObject();
        for (Module module : manager.all()) {
            if (!RecoveredConfiguration.included(module, scope)) continue;
            JsonObject record = new JsonObject();
            int flags = module.descriptorFlags();
            if ((flags & 2) == 0 && module.isEnabled()) {
                record.addProperty("__on", Boolean.valueOf(true));
            }
            if ((flags & 1) == 0) {
                if (module.getBinding() != 0) {
                    record.addProperty("__bind", (Number)Integer.toUnsignedLong(module.getBinding()));
                }
                if ((flags & 8) == 0 && module.isHoldBinding()) {
                    record.addProperty("__hold", Boolean.valueOf(true));
                }
            }
            for (Setting<?> setting : module.getSettings()) {
                if (!setting.isConfigured()) continue;
                record.add(setting.getKey(), SettingCodec.encode(setting));
            }
            root.add(module.getName(), (JsonElement)record);
        }
        if (scope == Scope.GLOBAL) {
            JsonArray bindings = new JsonArray();
            for (ProfileBinding profile : profileBindings) {
                if (profile.binding == 0) continue;
                JsonObject recordx = new JsonObject();
                recordx.addProperty("name", profile.name);
                recordx.addProperty("bind", (Number)Integer.toUnsignedLong(profile.binding));
                bindings.add((JsonElement)recordx);
            }
            root.add("profile_binds", (JsonElement)bindings);
        }
        return root;
    }

    public static List<ProfileBinding> profileBindings(JsonObject root) {
        ArrayList<ProfileBinding> result = new ArrayList<ProfileBinding>();
        JsonElement rows = root.get("profile_binds");
        if (rows != null && rows.isJsonArray()) {
            for (JsonElement element : rows.getAsJsonArray()) {
                JsonObject row;
                JsonElement name;
                if (!element.isJsonObject() || (name = (row = element.getAsJsonObject()).get("name")) == null || !name.isJsonPrimitive() || !name.getAsJsonPrimitive().isString()) continue;
                result.add(new ProfileBinding(name.getAsString(), RecoveredConfiguration.binding(row.get("bind"))));
            }
            return result;
        }
        return result;
    }

    public static int binding(JsonElement node) {
        if (node != null && node.isJsonPrimitive() && node.getAsJsonPrimitive().isNumber()) {
            int converted = (int)RecoveredMath.truncateLong(node.getAsDouble() + 0.5);
            return Integer.compareUnsigned(converted - 104, -103) >= 0 ? converted : 0;
        }
        return 0;
    }

    private static boolean enabled(JsonElement node) {
        return node != null && node.isJsonPrimitive() && node.getAsJsonPrimitive().isBoolean() && node.getAsBoolean();
    }

    public static boolean hasRecords(ModuleManager manager, JsonObject root, Scope scope) {
        for (Module module : manager.all()) {
            JsonElement node = root.get(module.getName());
            if (!RecoveredConfiguration.included(module, scope) || node == null || !node.isJsonObject()) continue;
            return true;
        }
        return false;
    }

    public static void apply(ModuleManager manager, JsonObject root, Scope scope) {
        for (Module module : manager.all()) {
            if (!RecoveredConfiguration.included(module, scope)) continue;
            JsonElement node = root.get(module.getName());
            JsonObject record = node != null && node.isJsonObject() ? node.getAsJsonObject() : new JsonObject();
            int flags = module.descriptorFlags();
            if ((flags & 1) == 0) {
                manager.setBinding(module, RecoveredConfiguration.binding(record.get("__bind")));
                module.setHoldBinding((flags & 8) == 0 && RecoveredConfiguration.enabled(record.get("__hold")));
            }
            for (Setting<?> setting : module.getSettings()) {
                JsonElement value = record.get(setting.getKey());
                if (value == null) {
                    setting.restoreSaved();
                    continue;
                }
                setting.restoreSaved();
                SettingCodec.decode(setting, value);
            }
            if ((flags & 2) != 0) continue;
            manager.requestEnabled(module, RecoveredConfiguration.enabled(record.get("__on")));
        }
    }

    public static void resetProfile(ModuleManager manager) {
        for (Module module : manager.all()) {
            if (!RecoveredConfiguration.included(module, Scope.PROFILE)) continue;
            manager.setBinding(module, 0);
            module.setHoldBinding(false);
            if ((module.descriptorFlags() & 2) == 0) {
                manager.requestEnabled(module, false);
            }
            for (Setting<?> setting : module.getSettings()) {
                setting.restoreSaved();
            }
        }
    }

    public static enum Scope {
        GLOBAL,
        PROFILE;

    }

    public static final class ProfileBinding {
        public final String name;
        public final int binding;

        public ProfileBinding(String name, int binding) {
            this.name = Objects.requireNonNull(name);
            this.binding = binding;
        }
    }
}

