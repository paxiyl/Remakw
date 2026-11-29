package dev.slinky.module;

import dev.slinky.client.ClientContext;
import dev.slinky.client.ClientEventBridge;
import dev.slinky.client.InputRouter;
import dev.slinky.client.ModuleActionService;
import dev.slinky.client.RelationshipService;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.hook.GameHooks;
import dev.slinky.client.rotation.RotationService;
import dev.slinky.config.ConfigurationSession;
import dev.slinky.module.EvidenceCatalog;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.ModuleStateQueue;
import dev.slinky.setting.Setting;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;
import net.minecraft.client.Minecraft;

public final class ModuleManager {
    private final Map<String, Module> byId = new LinkedHashMap<String, Module>();
    /** Script modules live outside byId so config, overlay and command code that walks all() never sees them. */
    private final List<Module> scriptModules = new CopyOnWriteArrayList<Module>();
    private final ClientContext context;
    private final InputRouter input;
    private final ConfigurationSession configurationSession = new ConfigurationSession();
    private final AtomicBoolean shutdown = new AtomicBoolean();
    private boolean pendingPersistence;
    private final ModuleStateQueue<Module> stateChanges = new ModuleStateQueue<Module>(new ModuleStateQueue.Lifecycle<Module>(){

        @Override
        public boolean enabled(Module module) {
            return module.isEnabled();
        }

        @Override
        public boolean cancelDisable(Module module) {
            SemanticEvent event = new SemanticEvent(4);
            event.module = module;
            ModuleManager.this.dispatch(event);
            return event.cancelled;
        }

        @Override
        public void mark(Module module, boolean enabled) {
            module.markEnabled(enabled);
        }

        @Override
        public void notifyChange(Module module, boolean enabled) {
            ModuleManager.this.dispatchLifecycle(module, enabled);
            if (!enabled) {
                ModuleActionService.release(module);
            }
        }

        @Override
        public void beforeDisableBatch() {
            ModuleManager.this.disablingListeners = ModuleManager.this.selectedListeners(5);
        }
    });
    private List<Module> disablingListeners;
    private Runnable persistence = new Runnable(){

        @Override
        public void run() {
        }
    };

    public ModuleManager() {
        this(new ClientContext(Minecraft.func_71410_x()));
    }

    public ModuleManager(ClientContext context) {
        this.context = context;
        this.input = new InputRouter(this);
        context.setGuiEnabled(() -> {
            Module gui = this.find("GUI");
            return gui != null && gui.isEnabled();
        });
    }

    public void register(Module module) {
        String id = ModuleManager.normalize(module.getId());
        if (this.byId.containsKey(id)) {
            throw new IllegalArgumentException("duplicate module id " + id);
        }
        this.byId.put(id, module);
    }

    public void registerScript(Module module) {
        if (!this.scriptModules.contains(module)) {
            this.scriptModules.add(module);
        }
    }

    public void unregisterScript(Module module) {
        this.scriptModules.remove(module);
    }

    /** Disables a script module (running its lifecycle) and removes it from the registry. */
    public void removeScript(Module module) {
        if (module.isEnabled()) {
            this.requestEnabled(module, false);
            this.applyPendingChanges();
        }
        this.scriptModules.remove(module);
    }

    public List<Module> scripts() {
        return Collections.unmodifiableList(new ArrayList<Module>(this.scriptModules));
    }

    /** Core modules followed by script modules; use for anything that must also drive scripts. */
    public List<Module> allModules() {
        ArrayList<Module> result = new ArrayList<Module>(this.byId.values());
        result.addAll(this.scriptModules);
        return Collections.unmodifiableList(result);
    }

    public void setPersistence(Runnable persistence) {
        this.persistence = persistence;
    }

    public synchronized void persist() {
        if (!this.shutdown.get()) {
            if (this.stateChanges.pending()) {
                this.pendingPersistence = true;
            } else {
                this.persistence.run();
            }
        }
    }

    public List<Module> all() {
        return Collections.unmodifiableList(new ArrayList<Module>(this.byId.values()));
    }

    public List<Module> inCategory(ModuleCategory category) {
        ArrayList<Module> result = new ArrayList<Module>();
        for (Module module : this.byId.values()) {
            if (module.getCategory() != category) continue;
            result.add(module);
        }
        return result;
    }

    public Module find(String name) {
        String normalized = ModuleManager.normalize(name);
        Module direct = this.byId.get(normalized);
        if (direct != null) {
            return direct;
        }
        for (Module module : this.byId.values()) {
            if (!ModuleManager.normalize(module.getName()).equals(normalized)) continue;
            return module;
        }
        for (Module module : this.scriptModules) {
            if (!ModuleManager.normalize(module.getId()).equals(normalized) && !ModuleManager.normalize(module.getName()).equals(normalized)) continue;
            return module;
        }
        return null;
    }

    /**
     * Modules whose descriptor flags include both 1 (no binding) and 2 (no saved on-state)
     * have no toggle and are never restored from config, so they must always be on.
     */
    public void enableAlwaysOn() {
        for (Module module : this.byId.values()) {
            if ((module.descriptorFlags() & 3) != 3 || module.isEnabled()) continue;
            try {
                this.requestEnabled(module, true);
            }
            catch (IllegalArgumentException ignored) {
            }
        }
    }

    public void toggle(Module module) {
        this.setEnabled(module, !module.isEnabled(), true);
    }

    public void setBinding(Module module, int binding) {
        if (this.find(module.getId()) != module) {
            throw new IllegalArgumentException("Binding owner is not registered");
        }
        module.setBinding(binding);
        SemanticEvent event = new SemanticEvent(24);
        event.module = module;
        this.dispatch(event);
    }

    public void setEnabled(Module module, boolean enabled, boolean save) {
        if (!this.shutdown.get()) {
            this.requestEnabled(module, enabled);
            if (save) {
                this.persist();
            }
        }
    }

    private void validateSettings(Module module, boolean enabled) {
        if (enabled && module instanceof dev.slinky.script.ScriptCardModule) {
            ((dev.slinky.script.ScriptCardModule)module).validateEnable();
        }
        if (enabled && module instanceof EvidenceModule) {
            for (Setting<?> setting : module.getSettings()) {
                if (setting.isConfigured()) continue;
                throw new IllegalArgumentException("Choose " + module.getName() + "." + setting.getKey() + " before enabling");
            }
        }
    }

    public boolean requestEnabled(Module module, boolean enabled) {
        if (this.shutdown.get()) {
            return false;
        }
        this.validateSettings(module, enabled);
        return this.stateChanges.request(module, enabled);
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    public void applyPendingChanges() {
        try {
            this.stateChanges.apply();
        }
        finally {
            this.disablingListeners = null;
        }
        ModuleManager moduleManager = this;
        synchronized (moduleManager) {
            if (this.pendingPersistence && !this.shutdown.get()) {
                this.pendingPersistence = false;
                this.persistence.run();
            }
        }
    }

    private void dispatchLifecycle(Module subject, boolean enabled) {
        List<Module> selected;
        SemanticEvent event = new SemanticEvent(5);
        event.module = subject;
        event.enabled = enabled;
        List<Module> list = selected = enabled ? this.selectedListeners(5) : new ArrayList<Module>(this.disablingListeners);
        if (!selected.contains(subject)) {
            selected.add(subject);
        }
        this.sortListeners(selected, 5);
        for (Module module : selected) {
            if (module == subject) {
                module.notifyLifecycle(enabled, this.context);
            }
            if (!module.listens(5)) continue;
            module.onEvent(this.context, event);
        }
    }

    public void clientTick(boolean start) {
        if (start) {
            dev.slinky.script.ScriptSystem.tickStart();
        }
        for (Module module : this.allModules()) {
            if (!module.isEnabled()) continue;
            if (start) {
                module.onClientTickStart(this.context);
                continue;
            }
            module.onClientTick(this.context);
        }
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    public void worldUnload() {
        this.stateChanges.clear();
        this.input.clear();
        try {
            for (Module module : this.allModules()) {
                module.onWorldUnload(this.context);
            }
        }
        finally {
            RelationshipService.clear();
            try {
                GameHooks.clear();
            }
            finally {
                try {
                    RotationService.reset(this.context);
                }
                finally {
                    ModuleActionService.clear();
                }
            }
        }
    }

    public void dispatch(SemanticEvent event) {
        for (Module module : this.selectedListeners(event.type)) {
            module.onEvent(this.context, event);
        }
    }

    public InputRouter input() {
        return this.input;
    }

    public ConfigurationSession configurationSession() {
        return this.configurationSession;
    }

    private List<Module> selectedListeners(int type) {
        ArrayList<Module> selected = new ArrayList<Module>();
        for (Module module : this.allModules()) {
            if (!module.isEnabled() || !module.listens(type)) continue;
            selected.add(module);
        }
        this.sortListeners(selected, type);
        return selected;
    }

    private void sortListeners(List<Module> selected, final int type) {
        Collections.sort(selected, new Comparator<Module>(){

            @Override
            public int compare(Module first, Module second) {
                return EvidenceCatalog.priority(second.getName(), type) - EvidenceCatalog.priority(first.getName(), type);
            }
        });
    }

    public synchronized void persistOnExit() {
        if (!this.shutdown.get()) {
            this.persistence.run();
        }
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    public void shutdown() {
        if (this.shutdown.compareAndSet(false, true)) {
            try {
                synchronized (this) {
                    this.persistence.run();
                    this.pendingPersistence = false;
                }
                this.stateChanges.clear();
                for (Module module : this.allModules()) {
                    if (!module.listens(26)) continue;
                    module.onEvent(this.context, new SemanticEvent(26));
                }
                for (Module module : this.allModules()) {
                    this.stateChanges.request(module, false);
                }
                this.applyPendingChanges();
                ArrayList<Module> enabled = new ArrayList<Module>();
                this.disablingListeners = this.selectedListeners(5);
                for (Module modulex : this.allModules()) {
                    if (!modulex.isEnabled()) continue;
                    enabled.add(modulex);
                }
                for (Module modulexx : enabled) {
                    modulexx.markEnabled(false);
                }
                try {
                    for (Module modulexx : enabled) {
                        this.dispatchLifecycle(modulexx, false);
                    }
                }
                finally {
                    this.disablingListeners = null;
                }
            }
            finally {
                for (Module module : this.allModules()) {
                    module.markEnabled(false);
                }
                this.pendingPersistence = false;
                this.disablingListeners = null;
                this.stateChanges.clear();
                try {
                    this.worldUnload();
                }
                finally {
                    try {
                        ClientEventBridge.install(null);
                    }
                    finally {
                        try {
                            GameHooks.install(null);
                        }
                        finally {
                            System.clearProperty("slinky.injected");
                        }
                    }
                }
            }
        }
    }

    public void renderTick(boolean start) {
        if (!start) {
            dev.slinky.script.ScriptSystem.renderTickEnd();
        }
        for (Module module : this.allModules()) {
            if (!module.isEnabled()) continue;
            if (start) {
                module.onRenderTickStart(this.context);
                continue;
            }
            module.onRenderTick(this.context);
        }
    }

    public ClientContext context() {
        return this.context;
    }

    private static String normalize(String value) {
        return value.toLowerCase(Locale.ROOT).replace(" ", "").replace("_", "").replace("-", "");
    }
}

