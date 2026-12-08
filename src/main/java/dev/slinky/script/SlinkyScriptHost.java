package dev.slinky.script;

import dev.slinky.SlinkyMod;
import dev.slinky.client.MinecraftFields;
import dev.slinky.client.RelationshipService;
import dev.slinky.inject.Platform;
import dev.slinky.inject.ReflectionHelper;
import dev.slinky.module.impl.FriendsModule;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.ModuleManager;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.ChoiceSetting;
import dev.slinky.setting.ColorSetting;
import dev.slinky.setting.NumberSetting;
import dev.slinky.setting.Setting;
import java.io.File;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.network.Packet;

/** Connects the script engine to Slinky's module manager, chat and input. */
public final class SlinkyScriptHost implements ScriptHost, Defaults {
    private final ModuleManager manager;
    private final Set<String> enemies = Collections.synchronizedSet(new HashSet<String>());

    public SlinkyScriptHost(ModuleManager manager) {
        this.manager = manager;
    }

    @Override
    public java.io.InputStream openResource(String path) {
        return Platform.resource(path);
    }

    // ---- loading ------------------------------------------------------------------------------
    @Override
    public File scriptsDirectory() {
        return SlinkyMod.slinkyDirectory().resolve("scripts").toFile();
    }

    @Override
    public String compileClasspath() {
        String payload = Platform.getPayloadPath();
        if (payload != null && !payload.isEmpty() && new File(payload).exists()) {
            return payload;
        }
        try {
            java.net.URL url = ScriptApi.class.getProtectionDomain().getCodeSource().getLocation();
            String text = url.toString();
            if (text.startsWith("jar:")) {
                int bang = text.indexOf("!/");
                url = new java.net.URL(text.substring(4, bang == -1 ? text.length() : bang));
            }
            return new File(url.toURI()).getAbsolutePath();
        } catch (Exception failure) {
            return null;
        }
    }

    @Override
    public ClassLoader parentClassLoader() {
        return ScriptApi.class.getClassLoader();
    }

    @Override
    public boolean conflictsWithBuiltIn(String name) {
        Module module = this.manager.find(name);
        return module != null && !(module instanceof ScriptModule);
    }

    @Override
    public ScriptHandle createModule(Script script) {
        return new ScriptModule(script);
    }

    @Override
    public void registerModule(Script script, ScriptHandle module, List<Object[]> settings) {
        ScriptModule card = (ScriptModule) module;
        card.configure(settings);
        this.manager.registerScript(card);
    }

    @Override
    public void removeModule(Script script, ScriptHandle module) {
        this.manager.removeScript((Module) module);
    }

    @Override
    public void disableModule(ScriptHandle module) {
        this.manager.requestEnabled((Module) module, false);
    }

    // ---- chat -------------------------------------------------------------------------------
    @Override
    public void print(String message) {
        ScriptChat.print(message);
    }

    @Override
    public void printRaw(String message) {
        ScriptChat.raw(message);
    }

    @Override
    public void printSuggest(String message, String hover, String suggestion) {
        ScriptChat.suggest(message, hover, suggestion);
    }

    // ---- modules ----------------------------------------------------------------------------
    private Module module(String name) {
        return name == null ? null : this.manager.find(name);
    }

    /**
     * Module whose settings a script is asking about. Scripts address their own settings by name
     * (a hard-coded scriptName, or getScriptName()); when that name matches no module - for example
     * the file was renamed - the settings of the script that is currently running are used.
     */
    private Module settingsModule(String name) {
        Module module = this.module(name);
        if (module != null) {
            return module;
        }
        Script active = ScriptInvoker.activeScript();
        ScriptHandle handle = active == null ? null : ScriptManager.scripts.get(active);
        return handle instanceof Module ? (Module) handle : null;
    }

    private static boolean sameName(String a, String b) {
        return a.equalsIgnoreCase(b) || a.replace(" ", "").equalsIgnoreCase(b.replace(" ", ""));
    }

    private static Setting<?> setting(Module module, String name) {
        if (module instanceof ScriptModule) {
            Setting<?> own = ((ScriptModule) module).scriptSetting(name);
            if (own != null) {
                return own;
            }
        }
        for (Setting<?> setting : module.getSettings()) {
            if (setting.getKey().equals(name) || setting.getLabel().equals(name)) {
                return setting;
            }
        }
        for (Setting<?> setting : module.getSettings()) {
            if (sameName(setting.getKey(), name) || sameName(setting.getLabel(), name)) {
                return setting;
            }
        }
        return null;
    }

    @Override
    public boolean moduleExists(String name) {
        return this.module(name) != null;
    }

    @Override
    public boolean isEnabled(String name) {
        Module module = this.module(name);
        return module != null && module.isEnabled();
    }

    @Override
    public void setEnabled(String name, boolean enabled) {
        Module module = this.module(name);
        if (module == null || module.isEnabled() == enabled) {
            return;
        }
        try {
            this.manager.requestEnabled(module, enabled);
        } catch (IllegalArgumentException failure) {
            ScriptChat.print("&c" + failure.getMessage());
        }
    }

    @Override
    public boolean isHidden(String name) {
        return false;
    }

    @Override
    public Map<String, Object> getSettings(String name) {
        Module module = this.settingsModule(name);
        if (module == null) {
            return null;
        }
        HashMap<String, Object> values = new HashMap<String, Object>();
        for (Setting<?> setting : module.getSettings()) {
            Object value = null;
            if (setting instanceof NumberSetting) {
                value = ((NumberSetting) setting).doubleValue();
            } else if (setting instanceof ChoiceSetting) {
                value = (double) ((ChoiceSetting) setting).index();
            } else if (setting instanceof BooleanSetting) {
                value = ((BooleanSetting) setting).isEnabled();
            }
            values.put(setting.getLabel(), value);
        }
        return values;
    }

    @Override
    public boolean getButton(String name, String settingName) {
        Module module = this.settingsModule(name);
        Setting<?> setting = module == null ? null : setting(module, settingName);
        return setting instanceof BooleanSetting && ((BooleanSetting) setting).isEnabled();
    }

    @Override
    public void setButton(String name, String settingName, boolean value) {
        Module module = this.settingsModule(name);
        Setting<?> setting = module == null ? null : setting(module, settingName);
        if (setting instanceof BooleanSetting) {
            try {
                ((BooleanSetting) setting).set(value);
            } catch (RuntimeException ignored) {
            }
        }
    }

    @Override
    public Object[] getSlider(String name, String settingName) {
        Module module = this.settingsModule(name);
        Setting<?> setting = module == null ? null : setting(module, settingName);
        if (setting instanceof NumberSetting) {
            NumberSetting number = (NumberSetting) setting;
            String suffix = module instanceof ScriptCardModule ? ((ScriptCardModule) module).suffix(setting) : "";
            String display = ScriptDisplay.number(number.doubleValue()) + (suffix.isEmpty() ? "" : " " + suffix);
            return new Object[]{number.doubleValue(), display, number.getMinimum(), number.getMaximum(), number.getStep()};
        }
        if (setting instanceof ChoiceSetting) {
            ChoiceSetting choice = (ChoiceSetting) setting;
            return new Object[]{(double) choice.index(), choice.selectedLabel(), 0.0, (double) (choice.getOptions().size() - 1), 1.0};
        }
        return null;
    }

    @Override
    public void setSlider(String name, String settingName, double value) {
        Module module = this.settingsModule(name);
        Setting<?> setting = module == null ? null : setting(module, settingName);
        try {
            if (setting instanceof NumberSetting) {
                NumberSetting number = (NumberSetting) setting;
                number.set(Math.max(number.getMinimum(), Math.min(number.getMaximum(), value)));
            } else if (setting instanceof ChoiceSetting) {
                ChoiceSetting choice = (ChoiceSetting) setting;
                choice.set(Math.max(0, Math.min(choice.getOptions().size() - 1, (int) Math.round(value))));
            }
        } catch (RuntimeException ignored) {
        }
    }

    @Override
    public int getColor(String name, String settingName) {
        Module module = this.settingsModule(name);
        Setting<?> setting = module == null ? null : setting(module, settingName);
        if (setting instanceof ColorSetting) {
            return ((ColorSetting) setting).get().argb();
        }
        return 0;
    }

    @Override
    public void showGui() {
        Module gui = this.manager.find("GUI");
        if (gui != null && !gui.isEnabled()) {
            this.manager.requestEnabled(gui, true);
        }
    }

    @Override
    public Map<String, List<String>> categories() {
        LinkedHashMap<String, List<String>> result = new LinkedHashMap<String, List<String>>();
        for (Module module : this.manager.allModules()) {
            ModuleCategory category = module.getCategory();
            String key = category.getDisplayName();
            List<String> names = result.get(key);
            if (names == null) {
                names = new ArrayList<String>();
                result.put(key, names);
            }
            names.add(module.getName());
        }
        return result;
    }

    @Override
    public Entity target(String module) {
        return null;
    }

    // ---- friends ----------------------------------------------------------------------------
    private EntityPlayer player(String name) {
        if (mc.field_71441_e == null || name == null) {
            return null;
        }
        for (EntityPlayer player : mc.field_71441_e.field_73010_i) {
            if (player.func_70005_c_().equalsIgnoreCase(name)) {
                return player;
            }
        }
        return null;
    }

    private void toggleFriend(EntityPlayer player) {
        Module friends = this.manager.find("Friends");
        if (friends instanceof FriendsModule) {
            ((FriendsModule) friends).toggle(player);
            this.manager.persist();
        }
    }

    @Override
    public boolean isFriend(String name) {
        EntityPlayer player = this.player(name);
        return player != null && (RelationshipService.flags(player) & 4) != 0;
    }

    @Override
    public void addFriend(String name) {
        EntityPlayer player = this.player(name);
        if (player != null && (RelationshipService.flags(player) & 4) == 0) {
            this.toggleFriend(player);
        }
    }

    @Override
    public void removeFriend(String name) {
        EntityPlayer player = this.player(name);
        if (player != null && (RelationshipService.flags(player) & 4) != 0) {
            this.toggleFriend(player);
        }
    }

    @Override
    public boolean isEnemy(String name) {
        return name != null && this.enemies.contains(name.toLowerCase(Locale.ROOT));
    }

    @Override
    public void addEnemy(String name) {
        if (name != null) {
            this.enemies.add(name.toLowerCase(Locale.ROOT));
        }
    }

    @Override
    public void removeEnemy(String name) {
        if (name != null) {
            this.enemies.remove(name.toLowerCase(Locale.ROOT));
        }
    }

    // ---- client -----------------------------------------------------------------------------
    @Override
    public String user() {
        return mc.func_110432_I() == null ? "" : mc.func_110432_I().func_111285_a();
    }

    @Override
    public String version() {
        return SlinkyMod.VERSION;
    }

    @Override
    public String uid() {
        return "506";
    }

    @Override
    public boolean runClientCommand(String command) {
        return false;
    }

    @Override
    public void sendPacket(Packet packet) {
        ScriptHooks.sendPacket(packet);
    }

    @Override
    public void sendPacketNoEvent(Packet packet) {
        ScriptHooks.sendPacketNoScripts(packet);
    }

    @Override
    public void setTimer(float speed) {
        MinecraftFields.timer(mc).field_74278_d = speed;
    }

    private static void invokeClick(String simple, String srg) {
        try {
            Method method = ReflectionHelper.findMethod(net.minecraft.client.Minecraft.class, mc, new String[]{srg, simple});
            if (method != null) {
                method.setAccessible(true);
                method.invoke(mc);
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    public void leftClick() {
        invokeClick("clickMouse", "func_147116_af");
    }

    @Override
    public void rightClick() {
        invokeClick("rightClickMouse", "func_147121_ag");
    }

    @Override
    public void attack(Entity entity) {
        if (mc.field_71439_g != null && entity != null) {
            mc.field_71439_g.func_71038_i();
            mc.field_71442_b.func_78764_a(mc.field_71439_g, entity);
        }
    }

    @Override
    public float[] lastRotations() {
        return ScriptHooks.lastRotations();
    }

    @Override
    public float movementYaw() {
        return ScriptHooks.movementYaw();
    }

    @Override
    public boolean isScaffolding() {
        return false;
    }

    @Override
    public boolean isTowering() {
        return false;
    }
}
