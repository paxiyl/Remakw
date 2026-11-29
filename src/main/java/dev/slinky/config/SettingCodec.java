package dev.slinky.config;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.ChoiceSetting;
import dev.slinky.setting.ColorSetting;
import dev.slinky.setting.NamedColorListSetting;
import dev.slinky.setting.NumberSetting;
import dev.slinky.setting.RangeSetting;
import dev.slinky.setting.Setting;
import dev.slinky.setting.StringListSetting;
import java.util.ArrayList;
import java.util.List;

public final class SettingCodec {
    private SettingCodec() {
    }

    public static JsonElement encode(Setting<?> setting) {
        if (setting instanceof BooleanSetting) {
            return new JsonPrimitive(Boolean.valueOf(((BooleanSetting)setting).isEnabled()));
        }
        if (setting instanceof NumberSetting) {
            return new JsonPrimitive((Number)((NumberSetting)setting).floatValue());
        }
        if (setting instanceof RangeSetting) {
            RangeSetting.Value v = (RangeSetting.Value)((RangeSetting)setting).get();
            JsonObject range = new JsonObject();
            range.addProperty("min", (Number)v.lower);
            range.addProperty("max", (Number)v.upper);
            return range;
        }
        if (setting instanceof ColorSetting) {
            ColorSetting.Value c = (ColorSetting.Value)((ColorSetting)setting).get();
            JsonObject rgb = new JsonObject();
            rgb.addProperty("r", (Number)c.red);
            rgb.addProperty("g", (Number)c.green);
            rgb.addProperty("b", (Number)c.blue);
            return rgb;
        }
        if (setting instanceof NamedColorListSetting) {
            return ((NamedColorListSetting)setting).encode();
        }
        if (!(setting instanceof StringListSetting)) {
            return new JsonPrimitive(setting.format());
        }
        JsonArray rows = new JsonArray();
        for (Object _name : (List)((StringListSetting)setting).get()) {
            String name = (String)_name;
            rows.add((JsonElement)new JsonPrimitive(name));
        }
        return rows;
    }

    public static void decode(Setting<?> setting, JsonElement value) {
        block12: {
            block13: {
                block17: {
                    block16: {
                        block15: {
                            float high;
                            block14: {
                                block11: {
                                    if (!(setting instanceof BooleanSetting)) break block11;
                                    if (!value.isJsonPrimitive() || !value.getAsJsonPrimitive().isBoolean()) break block12;
                                    ((BooleanSetting)setting).set(value.getAsBoolean());
                                    break block12;
                                }
                                if (setting instanceof ChoiceSetting) break block13;
                                if (!(setting instanceof NumberSetting)) break block14;
                                if (!SettingCodec.numeric(value)) break block12;
                                ((NumberSetting)setting).loadNumber(value.getAsDouble());
                                break block12;
                            }
                            if (!(setting instanceof RangeSetting) || !value.isJsonObject()) break block15;
                            RangeSetting range = (RangeSetting)setting;
                            JsonObject row = value.getAsJsonObject();
                            float low = SettingCodec.numeric(row.get("min")) ? row.get("min").getAsFloat() : Float.NaN;
                            float f = high = SettingCodec.numeric(row.get("max")) ? row.get("max").getAsFloat() : Float.NaN;
                            if (Float.isNaN(low) || Float.isNaN(high)) break block12;
                            if (high < low) {
                                low = high;
                            }
                            if ((float)range.minimum() > low) {
                                low = (float)range.minimum();
                            } else if (low > (float)range.maximum()) {
                                low = (float)range.maximum();
                            }
                            if ((float)range.minimum() > high) {
                                high = (float)range.minimum();
                            } else if (high > (float)range.maximum()) {
                                high = (float)range.maximum();
                            }
                            range.set(new RangeSetting.Value(low, high));
                            break block12;
                        }
                        if (!(setting instanceof ColorSetting) || !value.isJsonObject()) break block16;
                        JsonObject row = value.getAsJsonObject();
                        if (!SettingCodec.numeric(row.get("r")) || !SettingCodec.numeric(row.get("g")) || !SettingCodec.numeric(row.get("b"))) break block12;
                        float r = row.get("r").getAsFloat();
                        float g = row.get("g").getAsFloat();
                        float b = row.get("b").getAsFloat();
                        if (r >= 0.0f && r <= 1.0f && g >= 0.0f && g <= 1.0f && b >= 0.0f && b <= 1.0f) {
                            ((ColorSetting)setting).set(new ColorSetting.Value(r, g, b));
                        }
                        break block12;
                    }
                    if (!(setting instanceof NamedColorListSetting) || !value.isJsonArray()) break block17;
                    ((NamedColorListSetting)setting).loadRows(value.getAsJsonArray());
                    break block12;
                }
                if (!(setting instanceof StringListSetting) || !value.isJsonArray()) break block12;
                ArrayList<String> list = new ArrayList<String>();
                for (JsonElement element : value.getAsJsonArray()) {
                    if (!element.isJsonPrimitive() || !element.getAsJsonPrimitive().isString()) continue;
                    list.add(element.getAsString());
                }
                ((StringListSetting)setting).set(list);
                break block12;
            }
            if (value.isJsonPrimitive() && value.getAsJsonPrimitive().isString()) {
                ChoiceSetting choice = (ChoiceSetting)setting;
                for (int index = 0; index < choice.getOptions().size(); ++index) {
                    if (!choice.getOptions().get(index).equals(value.getAsString())) continue;
                    choice.set(index);
                    break;
                }
            }
        }
    }

    private static boolean numeric(JsonElement node) {
        return node != null && node.isJsonPrimitive() && node.getAsJsonPrimitive().isNumber();
    }
}

