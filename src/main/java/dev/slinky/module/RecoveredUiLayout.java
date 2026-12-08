package dev.slinky.module;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.slinky.inject.Platform;
import dev.slinky.module.Module;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.ChoiceSetting;
import dev.slinky.setting.Setting;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class RecoveredUiLayout {
    private static final Map<String, JsonObject> LAYOUTS = RecoveredUiLayout.read();

    private RecoveredUiLayout() {
    }

    /*
     * Enabled aggressive block sorting
     * Enabled unnecessary exception pruning
     * Enabled aggressive exception aggregation
     */
    private static Map<String, JsonObject> read() {
        InputStream stream = Platform.resource("/assets/slinkysemantic/ModuleUi.json");
        if (stream == null) {
            throw new IllegalStateException("Missing recovered UI layouts");
        }
        try (InputStreamReader reader = new InputStreamReader(stream, StandardCharsets.UTF_8);){
            LinkedHashMap<String, JsonObject> result = new LinkedHashMap<String, JsonObject>();
            for (JsonElement row : new JsonParser().parse((Reader)reader).getAsJsonObject().getAsJsonArray("modules")) {
                JsonObject layout = row.getAsJsonObject();
                String name = layout.get("module").getAsString();
                if (result.put(name, layout) == null) continue;
                throw new IllegalStateException("Duplicate UI layout " + name);
            }
            Map map = Collections.unmodifiableMap(result);
            return map;
        }
        catch (IOException var18) {
            throw new IllegalStateException(var18);
        }
    }

    public static List<Control> controls(Module module) {
        if (module instanceof dev.slinky.script.ScriptCardModule) {
            return ((dev.slinky.script.ScriptCardModule)module).controls();
        }
        JsonObject layout = LAYOUTS.get(module.getName());
        if (layout == null) {
            if (module.getSettings().isEmpty()) {
                return Collections.emptyList();
            }
            throw new IllegalStateException("Missing module UI " + module.getName());
        }
        JsonArray gates = layout.getAsJsonArray("gates");
        for (JsonElement row : layout.getAsJsonArray("variants")) {
            JsonObject variant = row.getAsJsonObject();
            JsonArray values = variant.getAsJsonArray("values");
            boolean match = true;
            for (int i = 0; i < gates.size(); ++i) {
                int value;
                Setting<?> setting = module.findSetting(gates.get(i).getAsString());
                if (setting instanceof BooleanSetting) {
                    value = ((BooleanSetting)setting).isEnabled() ? 1 : 0;
                } else {
                    if (!(setting instanceof ChoiceSetting)) {
                        throw new IllegalStateException("Invalid recovered UI gate");
                    }
                    value = ((ChoiceSetting)setting).index();
                }
                if (value == values.get(i).getAsInt()) continue;
                match = false;
                break;
            }
            if (!match) continue;
            ArrayList<Control> result = new ArrayList<Control>();
            for (JsonElement element : variant.getAsJsonArray("controls")) {
                JsonObject control = element.getAsJsonObject();
                if (control.has("section")) {
                    result.add(new Control(control.get("section").getAsString(), null));
                    continue;
                }
                String key = control.get("key").getAsString();
                Setting<?> settingx = module.findSetting(key);
                if (settingx == null) {
                    throw new IllegalStateException("Missing recovered UI setting " + module.getName() + "." + key);
                }
                if (!module.settingVisible(key)) continue;
                result.add(new Control(null, settingx));
            }
            return Collections.unmodifiableList(result);
        }
        throw new IllegalStateException("No recovered UI variant for " + module.getName());
    }

    public static final class Control {
        public final String section;
        public final Setting<?> setting;

        public Control(String section, Setting<?> setting) {
            this.section = section;
            this.setting = setting;
        }
    }
}

