package dev.slinky.setting;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import dev.slinky.config.ConfigurationJson;
import dev.slinky.config.RecoveredJsonRuntime;
import dev.slinky.setting.ColorSetting;
import dev.slinky.setting.Setting;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public final class NamedColorListSetting
extends Setting<List<NamedColorListSetting.Entry>> {
    public NamedColorListSetting(String key, String label) {
        super(key, label, Collections.emptyList());
    }

    @Override
    public synchronized void restoreSaved() {
        this.set(Collections.emptyList());
    }

    @Override
    public String format() {
        return this.encode().toString();
    }

    public JsonArray encode() {
        JsonArray result = new JsonArray();
        for (Object _entry : (List)this.get()) {
            Entry entry = (Entry)_entry;
            JsonObject row = new JsonObject();
            JsonObject rgb = new JsonObject();
            rgb.addProperty("r", (Number)entry.color.red);
            rgb.addProperty("g", (Number)entry.color.green);
            rgb.addProperty("b", (Number)entry.color.blue);
            row.addProperty("name", entry.name);
            row.add("color", (JsonElement)rgb);
            result.add((JsonElement)row);
        }
        return result;
    }

    @Override
    protected List<Entry> parse(String text) {
        JsonArray rows;
        try {
            rows = ConfigurationJson.parseValue(RecoveredJsonRuntime.cString(text)).getAsJsonArray();
        }
        catch (IOException var4) {
            throw new IllegalArgumentException("Invalid color-list bytes", var4);
        }
        return NamedColorListSetting.decodeRows(rows);
    }

    public void loadRows(JsonArray rows) {
        this.set(NamedColorListSetting.decodeRows(rows));
    }

    private static List<Entry> decodeRows(JsonArray rows) {
        ArrayList<Entry> result = new ArrayList<Entry>();
        for (JsonElement element : rows) {
            JsonObject row;
            JsonElement name;
            if (!element.isJsonObject() || (name = (row = element.getAsJsonObject()).get("name")) == null || !name.isJsonPrimitive() || !name.getAsJsonPrimitive().isString()) continue;
            ColorSetting.Value color = new ColorSetting.Value(1.0f, 1.0f, 1.0f);
            JsonElement value = row.get("color");
            if (value != null && value.isJsonObject()) {
                JsonObject c = value.getAsJsonObject();
                try {
                    for (String channel : new String[]{"r", "g", "b"}) {
                        JsonElement number = c.get(channel);
                        if (number != null && number.isJsonPrimitive() && number.getAsJsonPrimitive().isNumber()) continue;
                        throw new IllegalArgumentException("Color channel is not a JSON number");
                    }
                    float r = c.get("r").getAsFloat();
                    float g = c.get("g").getAsFloat();
                    float b = c.get("b").getAsFloat();
                    if (r >= 0.0f && r <= 1.0f && g >= 0.0f && g <= 1.0f && b >= 0.0f && b <= 1.0f) {
                        color = new ColorSetting.Value(r, g, b);
                    }
                }
                catch (RuntimeException runtimeException) {
                    // empty catch block
                }
            }
            result.add(new Entry(name.getAsString(), color));
        }
        return result;
    }

    @Override
    protected List<Entry> requireValid(List<Entry> value) {
        return Collections.unmodifiableList(new ArrayList(super.requireValid(value)));
    }

    public static final class Entry {
        public final String name;
        public final ColorSetting.Value color;

        public Entry(String name, ColorSetting.Value color) {
            this.name = name;
            this.color = color;
        }
    }
}

