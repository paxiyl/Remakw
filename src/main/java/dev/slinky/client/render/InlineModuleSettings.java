package dev.slinky.client.render;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.slinky.client.ItemPolicyService;
import dev.slinky.client.render.DrawPlan;
import dev.slinky.client.render.GuiPresentation;
import dev.slinky.client.render.GuiWidgets;
import dev.slinky.client.render.LoadedChunkAccess;
import dev.slinky.client.render.RecoveredGui;
import dev.slinky.inject.Platform;
import dev.slinky.module.EvidenceCatalog;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.RecoveredUiLayout;
import dev.slinky.module.impl.GhostHandModule;
import dev.slinky.module.impl.WeaponsModule;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.ChoiceSetting;
import dev.slinky.setting.ColorSetting;
import dev.slinky.setting.NamedColorListSetting;
import dev.slinky.setting.NumberSetting;
import dev.slinky.setting.RangeSetting;
import dev.slinky.setting.Setting;
import dev.slinky.setting.StringListSetting;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public final class InlineModuleSettings {
    private static final JsonObject METADATA = InlineModuleSettings.readMetadata();
    private static final Map<String, List<String>> ORDER = InlineModuleSettings.readOrder();
    private static final List<String> ITEMS = InlineModuleSettings.readItems(false);
    private static final List<String> BLOCKS = InlineModuleSettings.readItems(true);
    private final ModuleManager manager;
    private final GuiWidgets widgets;
    private final Map<Setting<?>, Record> records = new IdentityHashMap();
    private final Map<Setting<?>, GuiPresentation.Binding> scriptKeys = new IdentityHashMap<Setting<?>, GuiPresentation.Binding>();
    private final RecoveredGui.Toggle sticks = new RecoveredGui.Toggle();
    private final RecoveredGui.Toggle swordExcluded = new RecoveredGui.Toggle();

    public InlineModuleSettings(ModuleManager manager, GuiPresentation presentation, GuiPresentation.Tooltip tooltip) {
        this.manager = manager;
        this.widgets = new GuiWidgets(presentation, tooltip, (format, values) -> {
            Object[] args = new Object[values.length];
            for (int i = 0; i < values.length; ++i) {
                args[i] = values[i];
            }
            return String.format(Locale.ROOT, format.replace("%0.", "%."), args);
        });
    }

    /*
     * Enabled aggressive block sorting
     * Enabled unnecessary exception pruning
     * Enabled aggressive exception aggregation
     */
    private static JsonObject readMetadata() {
        try (InputStreamReader reader = new InputStreamReader(Platform.resource("/assets/slinkysemantic/WidgetMetadata.json"), StandardCharsets.UTF_8);){
            JsonObject jsonObject = new JsonParser().parse((Reader)reader).getAsJsonObject();
            return jsonObject;
        }
        catch (IOException var14) {
            throw new ExceptionInInitializerError(var14);
        }
    }

    /*
     * Enabled aggressive block sorting
     * Enabled unnecessary exception pruning
     * Enabled aggressive exception aggregation
     */
    private static Map<String, List<String>> readOrder() {
        LinkedHashMap<String, List<String>> result = new LinkedHashMap<String, List<String>>();
        try (InputStreamReader reader = new InputStreamReader(Platform.resource("/assets/slinkysemantic/ModuleUi.json"), StandardCharsets.UTF_8)) {
            JsonArray modules = new JsonParser().parse((Reader)reader).getAsJsonObject().getAsJsonArray("modules");
            for (JsonElement element : modules) {
                JsonObject module = element.getAsJsonObject();
                String name = module.get("module").getAsString();
                LinkedHashMap<String, LinkedHashSet<String>> edges = new LinkedHashMap<String, LinkedHashSet<String>>();
                for (JsonElement variantEl : module.getAsJsonArray("variants")) {
                    String previous = null;
                    HashMap<String, Integer> counts = new HashMap<String, Integer>();
                    for (JsonElement controlEl : variantEl.getAsJsonObject().getAsJsonArray("controls")) {
                        JsonObject row = controlEl.getAsJsonObject();
                        String token;
                        if (row.has("section")) {
                            String label = row.get("section").getAsString();
                            int count = counts.containsKey(label) ? counts.get(label) : 0;
                            counts.put(label, count + 1);
                            token = "section:" + count + ":" + label;
                        } else {
                            token = row.get("key").getAsString();
                        }
                        if (!edges.containsKey(token)) {
                            edges.put(token, new LinkedHashSet<String>());
                        }
                        if (previous != null) {
                            edges.get(previous).add(token);
                        }
                        previous = token;
                    }
                }
                ArrayList<String> order = new ArrayList<String>();
                while (order.size() < edges.size()) {
                    String next = null;
                    for (String tokenx : edges.keySet()) {
                        if (order.contains(tokenx)) continue;
                        boolean incoming = false;
                        for (Map.Entry<String, LinkedHashSet<String>> edge : edges.entrySet()) {
                            if (order.contains(edge.getKey()) || !edge.getValue().contains(tokenx)) continue;
                            incoming = true;
                            break;
                        }
                        if (incoming) continue;
                        next = tokenx;
                        break;
                    }
                    if (next == null) {
                        throw new IllegalStateException("Contradictory recovered UI order " + name);
                    }
                    order.add(next);
                }
                result.put(name, Collections.unmodifiableList(order));
            }
            return Collections.unmodifiableMap(result);
        }
        catch (IOException e) {
            throw new ExceptionInInitializerError(e);
        }
    }

    private Record record(Setting<?> setting) {
        Record record = this.records.get(setting);
        if (record == null) {
            record = new Record();
            this.records.put(setting, record);
        }
        return record;
    }

    private static String text(JsonObject row, String key, String fallback) {
        JsonElement value = row.get(key);
        return value != null && !value.isJsonNull() ? value.getAsString() : fallback;
    }

    private static float parameter(JsonObject row, String key) {
        JsonElement value = row.get(key);
        return value == null ? 0.0f : value.getAsJsonObject().get("value").getAsFloat();
    }

    private static JsonObject schema(Module module, Setting<?> setting) {
        for (JsonElement row : EvidenceCatalog.module(module.getName()).getAsJsonArray("settings")) {
            JsonObject value = row.getAsJsonObject();
            if (!value.get("key").getAsString().equals(setting.getKey())) continue;
            return value;
        }
        throw new IllegalStateException("Missing widget schema");
    }

    private static JsonObject metadata(Module module, Setting<?> setting) {
        return METADATA.getAsJsonObject(module.getName()).getAsJsonObject(setting.getKey());
    }

    private List<String> renderScript(dev.slinky.script.ScriptCardModule module, RecoveredGui.Runtime state, DrawPlan plan, RecoveredGui.Layout layout, float[] accent, double now) {
        ArrayList<String> drawn = new ArrayList<String>();
        for (RecoveredUiLayout.Control control : module.controls()) {
            if (control.setting == null) {
                this.widgets.section(plan, layout, control.section);
                continue;
            }
            Setting<?> setting = control.setting;
            drawn.add(setting.getKey());
            Record r = this.record(setting);
            if (setting instanceof dev.slinky.setting.ActionSetting) {
                if (this.widgets.button(state, plan, layout, setting.getLabel(), accent, now)) {
                    ((dev.slinky.setting.ActionSetting)setting).trigger();
                }
            } else if (setting instanceof BooleanSetting) {
                BooleanSetting flag = (BooleanSetting)setting;
                boolean next = this.widgets.checkbox(state, plan, layout, setting.getLabel(), r.toggle, flag.isEnabled(), accent, now);
                if (next != flag.isEnabled()) {
                    flag.set(next);
                }
            } else if (module.isKey(setting) && setting instanceof NumberSetting) {
                final NumberSetting keySetting = (NumberSetting)setting;
                GuiPresentation.Binding record = this.scriptKeys.get(setting);
                if (record == null) {
                    record = new GuiPresentation.Binding((int)keySetting.doubleValue(), false, keySetting, key -> keySetting.set(Double.valueOf(Math.max(0, Math.min(255, key)))));
                    this.scriptKeys.put(setting, record);
                } else if (state.mode != 1 || state.identity != record.identity) {
                    record.key = (int)keySetting.doubleValue();
                }
                this.widgets.keyRow(state, plan, layout, setting.getLabel(), record, accent);
            } else if (setting instanceof ColorSetting) {
                final ColorSetting colorSetting = (ColorSetting)setting;
                ColorSetting.Value rgb = colorSetting.get();
                this.widgets.color(state, plan, layout, setting.getLabel(), new float[]{rgb.red, rgb.green, rgb.blue}, next -> colorSetting.set(new ColorSetting.Value(next[0], next[1], next[2])), now);
            } else if (setting instanceof NumberSetting) {
                NumberSetting number = (NumberSetting)setting;
                boolean whole = number.getStep() >= 1.0 && number.getStep() == Math.rint(number.getStep()) && number.getMinimum() == Math.rint(number.getMinimum());
                String suffix = module.suffix(setting);
                String format = (whole ? "%.0f" : "%.2f") + (suffix.isEmpty() ? "" : " " + suffix.replace("%", "%%"));
                float next = this.widgets.number(state, plan, layout, setting.getLabel(), format, r.lower, r.number, (float)number.getMinimum(), (float)number.getMaximum(), (float)number.getStep(), 0.0f, number.floatValue(), accent, now);
                if (Float.floatToRawIntBits(next) != Float.floatToRawIntBits(number.floatValue())) {
                    number.set(Double.valueOf(Math.max(number.getMinimum(), Math.min(number.getMaximum(), (double)next))));
                }
            } else if (setting instanceof ChoiceSetting) {
                ChoiceSetting choice = (ChoiceSetting)setting;
                String suffix = module.suffix(setting);
                String shown = choice.selectedLabel() + (suffix.isEmpty() ? "" : " " + suffix);
                if (this.widgets.cycle(state, plan, layout, setting.getLabel(), shown, accent, now)) {
                    choice.set((choice.index() + 1) % choice.getOptions().size());
                }
            }
        }
        return Collections.unmodifiableList(drawn);
    }

    public List<String> render(Module module, RecoveredGui.Runtime state, DrawPlan plan, RecoveredGui.Layout layout, float[] accent, double now) {
        if (module instanceof dev.slinky.script.ScriptCardModule) {
            return this.renderScript((dev.slinky.script.ScriptCardModule)module, state, plan, layout, accent, now);
        }
        ArrayList<String> drawn = new ArrayList<String>();
        List<String> order = ORDER.get(module.getName());
        if (order == null) {
            return Collections.unmodifiableList(drawn);
        }
        for (String token : order) {
            boolean nextValue;
            RecoveredUiLayout.Control next = null;
            HashMap<String, Integer> counts = new HashMap<String, Integer>();
            for (RecoveredUiLayout.Control control : RecoveredUiLayout.controls(module)) {
                String candidate;
                if (control.setting == null) {
                    int count = counts.containsKey(control.section) ? (Integer)counts.get(control.section) : 0;
                    counts.put(control.section, count + 1);
                    candidate = "section:" + count + ":" + control.section;
                } else {
                    candidate = control.setting.getKey();
                }
                if (!token.equals(candidate)) continue;
                next = control;
                break;
            }
            if (next == null) continue;
            drawn.add(token);
            if (next.setting == null) {
                this.widgets.section(plan, layout, next.section);
                continue;
            }
            Setting<?> setting = next.setting;
            if (module instanceof WeaponsModule && setting.getKey().equals("extra_items")) {
                WeaponsModule weapons = (WeaponsModule)module;
                boolean old = weapons.sticksEnabled();
                nextValue = this.widgets.checkbox(state, plan, layout, "Sticks", this.sticks, old, accent, now);
                if (nextValue != old) {
                    weapons.setSticksEnabled(nextValue);
                    this.changed(module, setting, true);
                }
                drawn.add("derived:sticks");
            }
            this.draw(module, setting, state, plan, layout, accent, now);
            if (!(module instanceof GhostHandModule) || !setting.getKey().equals("require_mouse_pressed")) continue;
            GhostHandModule ghost = (GhostHandModule)module;
            boolean old = ghost.swordExcluded();
            nextValue = this.widgets.checkbox(state, plan, layout, "Not holding a sword", this.swordExcluded, old, accent, now);
            if (nextValue != old) {
                ghost.setSwordExcluded(nextValue);
                this.changed(module, module.findSetting("allow_using_sword"), true);
            }
            drawn.add("derived:sword_excluded");
        }
        return Collections.unmodifiableList(drawn);
    }

    private void changed(Module module, Setting<?> setting, boolean dirty) {
        module.afterSettingControl(setting.getKey(), this.manager.context());
        if (dirty) {
            this.manager.configurationSession().controlChanged();
        }
        this.manager.persist();
    }

    private void draw(Module module, Setting<?> setting, RecoveredGui.Runtime state, DrawPlan plan, RecoveredGui.Layout layout, float[] accent, double now) {
        Setting value;
        JsonObject info = InlineModuleSettings.metadata(module, setting);
        JsonObject schema = InlineModuleSettings.schema(module, setting);
        String label = InlineModuleSettings.text(info, "label", setting.getLabel());
        Record r = this.record(setting);
        boolean dirty = false;
        boolean mutated = false;
        if (setting instanceof BooleanSetting) {
            value = (BooleanSetting)setting;
            boolean next = this.widgets.checkbox(state, plan, layout, label, r.toggle, ((BooleanSetting)value).isEnabled(), accent, now);
            if (next != ((BooleanSetting)value).isEnabled()) {
                value.set(next);
                mutated = true;
                dirty = true;
            }
        } else if (setting instanceof NumberSetting) {
            value = (NumberSetting)setting;
            float next = this.widgets.number(state, plan, layout, label, InlineModuleSettings.text(info, "format", null), r.lower, r.number, (float)((NumberSetting)value).getMinimum(), (float)((NumberSetting)value).getMaximum(), InlineModuleSettings.parameter(schema, "step_observation"), InlineModuleSettings.parameter(schema, "extra_ui_parameter_observation"), ((NumberSetting)value).floatValue(), accent, now);
            dirty = r.number.active;
            if (Float.floatToRawIntBits(next) != Float.floatToRawIntBits(((NumberSetting)value).floatValue())) {
                value.set(Double.valueOf(next));
                mutated = true;
            }
        } else if (setting instanceof RangeSetting) {
            value = (RangeSetting)setting;
            RangeSetting.Value old = (RangeSetting.Value)value.get();
            JsonObject extra = schema.getAsJsonObject("extra_ui_parameter_observations");
            float step = extra == null ? 0.0f : InlineModuleSettings.parameter(extra, "0x30");
            float scale = extra == null ? 0.0f : InlineModuleSettings.parameter(extra, "0x34");
            float[] next = this.widgets.range(state, plan, layout, label, InlineModuleSettings.text(info, "format", null), InlineModuleSettings.text(info, "pair_format", null), r.lower, r.upper, r.range, (float)((RangeSetting)value).minimum(), (float)((RangeSetting)value).maximum(), step, scale, (float)old.lower, (float)old.upper, accent, now);
            boolean bl = dirty = r.range.lower.active || r.range.upper.active;
            if (next[0] != (float)old.lower || next[1] != (float)old.upper) {
                value.set(new RangeSetting.Value(next[0], next[1]));
                mutated = true;
            }
        } else if (setting instanceof ChoiceSetting) {
            value = (ChoiceSetting)setting;
            r.selected[0] = ((ChoiceSetting)value).index();
            boolean bl = dirty = (this.widgets.choice(state, plan, layout, label, r.choice, ((ChoiceSetting)value).getOptions(), r.selected, info.get("flag").getAsInt(), accent, now, arg_0 -> this.lambda$draw$1((ChoiceSetting)value, module, setting, arg_0)) & 0xFF) != 0;
            if (r.selected[0] != ((ChoiceSetting)value).index()) {
                value.set(r.selected[0]);
                mutated = true;
            }
        } else if (setting instanceof ColorSetting) {
            value = (ColorSetting)setting;
            ColorSetting.Value rgb = (ColorSetting.Value)value.get();
            dirty = this.widgets.color(state, plan, layout, label, new float[]{rgb.red, rgb.green, rgb.blue}, arg_0 -> this.lambda$draw$2((ColorSetting)value, module, setting, arg_0), now);
        } else {
            dirty = this.widgets.list(state, plan, layout, label, InlineModuleSettings.text(info, "title", label), InlineModuleSettings.filter(module, setting), setting instanceof NamedColorListSetting ? 1 : 0, this.list(module, setting), info.get("suggestions_endpoint_present").getAsBoolean() ? InlineModuleSettings.suggestions(module) : null, now);
        }
        boolean coupled = false;
        if (!(setting instanceof NamedColorListSetting) && !(setting instanceof StringListSetting) || dirty || mutated) {
            coupled = module.afterSettingControl(setting.getKey(), this.manager.context());
        }
        if (dirty) {
            this.manager.configurationSession().controlChanged();
        }
        if (mutated || coupled) {
            this.manager.persist();
        }
    }

    private static RecoveredGui.Filter filter(Module module, Setting<?> setting) {
        return module.getName().equals("Friends") ? (text, ch) -> {
            if (text.length() < 16 && (ch >= 97 && ch <= 122 || ch >= 65 && ch <= 90 || ch >= 48 && ch <= 57 || ch == 95)) {
                text.append((char)ch);
            }
        } : RecoveredGui::catalogFilter;
    }

    /*
     * Enabled aggressive block sorting
     * Enabled unnecessary exception pruning
     * Enabled aggressive exception aggregation
     */
    private static List<String> readItems(boolean blocks) {
        try (InputStreamReader reader = new InputStreamReader(Platform.resource("/assets/slinkysemantic/ItemCatalog.json"), StandardCharsets.UTF_8);){
            ArrayList<String> names = new ArrayList<String>();
            for (JsonElement element : new JsonParser().parse((Reader)reader).getAsJsonArray()) {
                JsonObject item = element.getAsJsonObject();
                if (blocks && item.get("id").getAsInt() >= 256) continue;
                names.add(item.get("name").getAsString());
            }
            List list = Collections.unmodifiableList(names);
            return list;
        }
        catch (IOException var17) {
            throw new ExceptionInInitializerError(var17);
        }
    }

    private static List<String> suggestions(Module module) {
        return module.getName().equals("Block ESP") ? BLOCKS : ITEMS;
    }

    private GuiWidgets.ListData list(final Module module, final Setting<?> setting) {
        return new GuiWidgets.ListData(){

            @Override
            public long size() {
                return setting instanceof NamedColorListSetting ? (long)((List)((NamedColorListSetting)setting).get()).size() : (long)((List)((StringListSetting)setting).get()).size();
            }

            @Override
            public String name(long index) {
                return setting instanceof NamedColorListSetting ? ((NamedColorListSetting.Entry)((List)((NamedColorListSetting)setting).get()).get((int)((int)index))).name : (String)((List)((StringListSetting)setting).get()).get((int)index);
            }

            @Override
            public float[] color(long index) {
                ColorSetting.Value value = ((NamedColorListSetting.Entry)((List)((NamedColorListSetting)setting).get()).get((int)((int)index))).color;
                return new float[]{value.red, value.green, value.blue};
            }

            @Override
            public void color(long index, float[] rgb) {
                NamedColorListSetting value = (NamedColorListSetting)setting;
                ArrayList<NamedColorListSetting.Entry> rows = new ArrayList<NamedColorListSetting.Entry>((Collection)value.get());
                rows.set((int)index, new NamedColorListSetting.Entry(((NamedColorListSetting.Entry)rows.get((int)((int)index))).name, new ColorSetting.Value(rgb[0], rgb[1], rgb[2])));
                value.set(rows);
                InlineModuleSettings.this.changed(module, setting, false);
            }

            @Override
            public void add(String name, float[] rgb) {
                if (setting instanceof NamedColorListSetting) {
                    int id;
                    int n = id = module.getName().equals("Block ESP") ? LoadedChunkAccess.blockIdentifier(name) : ItemPolicyService.identifier(name);
                    if (id < 0) {
                        return;
                    }
                    NamedColorListSetting value = (NamedColorListSetting)setting;
                    ArrayList<NamedColorListSetting.Entry> rows = new ArrayList<NamedColorListSetting.Entry>((Collection)value.get());
                    for (NamedColorListSetting.Entry row : rows) {
                        if (!row.name.equals(name)) continue;
                        return;
                    }
                    rows.add(new NamedColorListSetting.Entry(name, new ColorSetting.Value(rgb[0], rgb[1], rgb[2])));
                    rows.sort((a, b) -> Integer.compare(ItemPolicyService.identifier(a.name), ItemPolicyService.identifier(b.name)));
                    value.set(rows);
                } else {
                    StringListSetting value = (StringListSetting)setting;
                    ArrayList<String> rows = new ArrayList<String>((Collection)value.get());
                    if (rows.contains(name)) {
                        return;
                    }
                    rows.add(name);
                    value.set(rows);
                }
                InlineModuleSettings.this.changed(module, setting, false);
            }

            @Override
            public void remove(long index) {
                if (setting instanceof NamedColorListSetting) {
                    NamedColorListSetting value = (NamedColorListSetting)setting;
                    ArrayList rows = new ArrayList((Collection)value.get());
                    rows.remove((int)index);
                    value.set(rows);
                } else {
                    StringListSetting value = (StringListSetting)setting;
                    ArrayList rows = new ArrayList((Collection)value.get());
                    rows.remove((int)index);
                    value.set(rows);
                }
                InlineModuleSettings.this.changed(module, setting, false);
            }
        };
    }

    private /* synthetic */ void lambda$draw$2(ColorSetting value, Module module, Setting setting, float[] nextx) {
        value.set(new ColorSetting.Value(nextx[0], nextx[1], nextx[2]));
        this.changed(module, setting, false);
    }

    private /* synthetic */ void lambda$draw$1(ChoiceSetting value, Module module, Setting setting, int index) {
        value.set(index);
        this.changed(module, setting, false);
    }

    private static final class Record {
        final Object lower = new Object();
        final Object upper = new Object();
        final RecoveredGui.Toggle toggle = new RecoveredGui.Toggle();
        final RecoveredGui.Slider number = new RecoveredGui.Slider();
        final GuiWidgets.Range range = new GuiWidgets.Range();
        final GuiWidgets.Choice choice = new GuiWidgets.Choice();
        final int[] selected = new int[]{0};

        private Record() {
        }
    }
}

