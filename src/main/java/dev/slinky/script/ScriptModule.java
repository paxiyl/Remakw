package dev.slinky.script;

import dev.slinky.client.ClientContext;
import dev.slinky.module.RecoveredUiLayout;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.ChoiceSetting;
import dev.slinky.setting.ColorSetting;
import dev.slinky.setting.NumberSetting;
import dev.slinky.setting.Setting;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

/** One loaded script, shown as a card on the Scripts tab. */
public final class ScriptModule extends ScriptCardModule implements ScriptHandle {
    private final Script script;
    private final List<Setting<?>> registered = new ArrayList<Setting<?>>();
    private final Map<String, String> suffixes = new HashMap<String, String>();
    private final java.util.Set<Setting<?>> keySettings = new HashSet<Setting<?>>();
    private String subtitle = "";

    public ScriptModule(Script script) {
        super(script.name, script.name, "Script");
        this.script = script;
    }

    public Script script() {
        return this.script;
    }

    @Override
    public int descriptorFlags() {
        return 0;
    }

    @Override
    public String subtitle() {
        return this.subtitle.isEmpty() ? "Script" : this.subtitle;
    }

    @Override
    public String suffix(Setting<?> setting) {
        String value = this.suffixes.get(setting.getKey());
        return value == null ? "" : value;
    }

    @Override
    public boolean isKey(Setting<?> setting) {
        return this.keySettings.contains(setting);
    }

    @Override
    public void validateEnable() {
        if (this.script.failed) {
            throw new IllegalArgumentException("Script " + this.script.name + " failed to load, see chat for the error");
        }
        if (ScriptManager.loading) {
            throw new IllegalArgumentException("Scripts are still loading...");
        }
    }

    @Override
    protected void onEnable(ClientContext context) {
        ScriptManager.onEnable(this.script);
    }

    @Override
    protected void onDisable(ClientContext context) {
        ScriptManager.onDisable(this.script);
    }

    private String uniqueKey(String label) {
        String key = label;
        int n = 2;
        while (this.findSetting(key) != null) {
            key = label + " #" + n++;
        }
        return key;
    }

    /** Turns the settings a script registered in onLoad (ScriptManager.pendingSettings) into card controls. */
    public void configure(List<Object[]> settings) {
        for (Object[] entry : settings) {
            switch ((Integer) entry[0]) {
                case 0: {
                    String text = (String) entry[1];
                    this.controls.add(new RecoveredUiLayout.Control(text, null));
                    if (this.subtitle.isEmpty()) {
                        this.subtitle = text;
                    }
                    break;
                }
                case 1: {
                    String label = (String) entry[1];
                    BooleanSetting setting = this.add(new BooleanSetting(this.uniqueKey(label), label, (Boolean) entry[2]));
                    this.registered.add(setting);
                    this.controls.add(new RecoveredUiLayout.Control(null, setting));
                    break;
                }
                case 2: {
                    String label = (String) entry[1];
                    double min = (Double) entry[4];
                    double max = (Double) entry[5];
                    if (max < min) {
                        double swap = min;
                        min = max;
                        max = swap;
                    }
                    double value = Math.max(min, Math.min(max, (Double) entry[3]));
                    NumberSetting setting = this.add(new NumberSetting(this.uniqueKey(label), label, value, min, max, Math.max(0.0, (Double) entry[6])));
                    this.suffixes.put(setting.getKey(), entry[2] == null ? "" : (String) entry[2]);
                    this.registered.add(setting);
                    this.controls.add(new RecoveredUiLayout.Control(null, setting));
                    break;
                }
                case 3: {
                    String label = (String) entry[1];
                    String[] modes = (String[]) entry[4];
                    if (modes == null || modes.length == 0) {
                        break;
                    }
                    int index = Math.max(0, Math.min(modes.length - 1, (Integer) entry[3]));
                    ChoiceSetting setting = this.add(new ChoiceSetting(this.uniqueKey(label), label, index, modes));
                    this.suffixes.put(setting.getKey(), entry[2] == null ? "" : (String) entry[2]);
                    this.registered.add(setting);
                    this.controls.add(new RecoveredUiLayout.Control(null, setting));
                    break;
                }
                case 4: {
                    this.controls.add(new RecoveredUiLayout.Control((String) entry[1], null));
                    break;
                }
                case 5: {
                    String label = (String) entry[1];
                    double key = Math.max(0, Math.min(255, (Integer) entry[2]));
                    NumberSetting setting = this.add(new NumberSetting(this.uniqueKey(label), label, key, 0.0, 255.0, 1.0));
                    this.keySettings.add(setting);
                    this.registered.add(setting);
                    this.controls.add(new RecoveredUiLayout.Control(null, setting));
                    break;
                }
                case 6: {
                    String label = (String) entry[1];
                    ColorSetting setting = this.add(new ColorSetting(this.uniqueKey(label), label));
                    setting.set(new ColorSetting.Value(clamp((Integer) entry[2]) / 255.0f, clamp((Integer) entry[3]) / 255.0f, clamp((Integer) entry[4]) / 255.0f));
                    this.registered.add(setting);
                    this.controls.add(new RecoveredUiLayout.Control(null, setting));
                    break;
                }
                default:
                    break;
            }
        }
    }

    private static float clamp(int channel) {
        return (float) Math.max(0, Math.min(255, channel));
    }

    public Setting<?> scriptSetting(String label) {
        for (Setting<?> setting : this.registered) {
            if (setting.getLabel().equals(label)) {
                return setting;
            }
        }
        for (Setting<?> setting : this.registered) {
            if (setting.getLabel().equalsIgnoreCase(label)) {
                return setting;
            }
        }
        return null;
    }
}
