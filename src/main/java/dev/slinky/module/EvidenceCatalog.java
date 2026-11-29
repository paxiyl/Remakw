package dev.slinky.module;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.slinky.inject.Platform;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.ChoiceSetting;
import dev.slinky.setting.ColorSetting;
import dev.slinky.setting.NamedColorListSetting;
import dev.slinky.setting.NumberSetting;
import dev.slinky.setting.RangeSetting;
import dev.slinky.setting.Setting;
import dev.slinky.setting.StringListSetting;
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

public final class EvidenceCatalog {
    private static final Map<String, JsonObject> MODULES = EvidenceCatalog.read();
    private static final Map<String, JsonObject> DESCRIPTORS = EvidenceCatalog.readDescriptors();

    private EvidenceCatalog() {
    }

    /*
     * Enabled aggressive block sorting
     * Enabled unnecessary exception pruning
     * Enabled aggressive exception aggregation
     */
    private static Map<String, JsonObject> readDescriptors() {
        InputStream stream = Platform.resource("/assets/slinkysemantic/ModuleDescriptors.json");
        if (stream == null) {
            throw new IllegalStateException("Missing module role metadata");
        }
        try (InputStreamReader reader = new InputStreamReader(stream, StandardCharsets.UTF_8);){
            LinkedHashMap<String, JsonObject> result = new LinkedHashMap<String, JsonObject>();
            for (JsonElement element : new JsonParser().parse((Reader)reader).getAsJsonArray()) {
                JsonObject row = element.getAsJsonObject();
                result.put(row.get("module").getAsString(), row);
            }
            Map map = Collections.unmodifiableMap(result);
            return map;
        }
        catch (IOException var17) {
            throw new IllegalStateException(var17);
        }
    }

    public static int descriptorFlags(String name) {
        JsonArray observations = DESCRIPTORS.get(name).getAsJsonArray("observations");
        return observations.size() == 0 ? 0 : observations.get(0).getAsJsonObject().get("flags").getAsInt();
    }

    public static int descriptorCategory(String name) {
        JsonArray observations = DESCRIPTORS.get(name).getAsJsonArray("observations");
        return observations.size() == 0 ? -1 : observations.get(0).getAsJsonObject().get("category").getAsInt();
    }

    /*
     * Enabled aggressive block sorting
     * Enabled unnecessary exception pruning
     * Enabled aggressive exception aggregation
     */
    private static Map<String, JsonObject> read() {
        InputStream stream = Platform.resource("/assets/slinkysemantic/MetadataCatalog.json");
        if (stream == null) {
            throw new IllegalStateException("Missing recovered setting catalogue");
        }
        try (InputStreamReader reader = new InputStreamReader(stream, StandardCharsets.UTF_8);){
            JsonObject root = new JsonParser().parse((Reader)reader).getAsJsonObject();
            LinkedHashMap<String, JsonObject> modules = new LinkedHashMap<String, JsonObject>();
            for (JsonElement row : root.getAsJsonArray("modules")) {
                JsonObject m = row.getAsJsonObject();
                if (modules.put(m.get("module").getAsString(), m) == null) continue;
                throw new IllegalStateException("Duplicate module descriptor");
            }
            Map map = Collections.unmodifiableMap(modules);
            return map;
        }
        catch (IOException var18) {
            throw new IllegalStateException(var18);
        }
    }

    public static JsonObject module(String name) {
        JsonObject record = MODULES.get(name);
        if (record == null) {
            throw new IllegalArgumentException("Unknown recovered module " + name);
        }
        return record;
    }

    public static List<String> moduleNames() {
        return Collections.unmodifiableList(new ArrayList<String>(MODULES.keySet()));
    }

    public static List<Setting<?>> settings(String name) {
        ArrayList result = new ArrayList();
        for (JsonElement element : EvidenceCatalog.module(name).getAsJsonArray("settings")) {
            Setting setting;
            JsonObject row = element.getAsJsonObject();
            String key = row.get("key").getAsString();
            String label = EvidenceCatalog.text(row, "label", EvidenceCatalog.text(row, "format", key));
            String type = row.get("type").getAsString();
            double min = EvidenceCatalog.observation(row, "minimum_observation", 0.0);
            double max = EvidenceCatalog.observation(row, "maximum_observation", 0.0);
            if (type.equals("boolean")) {
                setting = new BooleanSetting(key, label, false);
            } else if (type.equals("number")) {
                setting = new NumberSetting(key, label, min, min, max, 0.0);
            } else if (type.equals("range")) {
                setting = new RangeSetting(key, label, min, min, min, max);
            } else if (!type.equals("choice")) {
                if (type.equals("list")) {
                    setting = row.get("kind_observation").getAsInt() == 1 ? new NamedColorListSetting(key, label) : new StringListSetting(key, label, Collections.emptyList());
                } else {
                    if (!type.equals("color")) {
                        throw new IllegalStateException("Unmodelled setting type " + type);
                    }
                    setting = new ColorSetting(key, label);
                }
            } else {
                JsonArray choices = row.getAsJsonArray("options");
                String[] options = new String[choices.size()];
                for (int i = 0; i < choices.size(); ++i) {
                    JsonObject choice = choices.get(i).getAsJsonObject();
                    if (choice.get("value").getAsInt() != i) {
                        throw new IllegalStateException("Non-contiguous choice");
                    }
                    options[i] = choice.get("label").getAsString();
                }
                setting = new ChoiceSetting(key, label, 0, options);
            }
            setting.markUnconfigured();
            result.add(setting);
        }
        return result;
    }

    private static String text(JsonObject object, String key, String fallback) {
        JsonElement value = object.get(key);
        return value != null && !value.isJsonNull() ? value.getAsString() : fallback;
    }

    private static double observation(JsonObject row, String key, double fallback) {
        JsonElement value = row.get(key);
        return value != null && !value.isJsonNull() ? value.getAsJsonObject().get("value").getAsDouble() : fallback;
    }

    public static int priority(String name, int event) {
        JsonObject record = MODULES.get(name);
        if (record == null) {
            // Script modules are not part of the recovered catalog: neutral priority.
            return 0;
        }
        for (JsonElement descriptor : record.getAsJsonArray("descriptor_observations")) {
            for (JsonElement callback : descriptor.getAsJsonObject().getAsJsonArray("callbacks")) {
                JsonObject c = callback.getAsJsonObject();
                if (c.get("event").getAsInt() != event) continue;
                return c.get("priority_signed").getAsInt();
            }
        }
        return 0;
    }
}

