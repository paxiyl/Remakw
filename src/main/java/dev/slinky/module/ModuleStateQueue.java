package dev.slinky.module;

import java.util.ArrayList;
import java.util.List;

public final class ModuleStateQueue<T> {
    private final Lifecycle<T> lifecycle;
    private final List<T> enables = new ArrayList<T>();
    private final List<T> disables = new ArrayList<T>();

    public ModuleStateQueue(Lifecycle<T> lifecycle) {
        this.lifecycle = lifecycle;
    }

    public synchronized boolean request(T module, boolean enabled) {
        if (this.lifecycle.enabled(module) == enabled) {
            return true;
        }
        if ((enabled ? this.enables : this.disables).contains(module)) {
            return true;
        }
        if (!enabled && this.lifecycle.cancelDisable(module)) {
            return false;
        }
        (enabled ? this.enables : this.disables).add(module);
        return true;
    }

    public synchronized void apply() {
        for (T module : this.enables) {
            this.lifecycle.mark(module, true);
        }
        for (int i = 0; i < this.enables.size(); ++i) {
            this.lifecycle.notifyChange(this.enables.get(i), true);
        }
        this.enables.clear();
        this.lifecycle.beforeDisableBatch();
        for (T module : this.disables) {
            this.lifecycle.mark(module, false);
        }
        for (int i = 0; i < this.disables.size(); ++i) {
            this.lifecycle.notifyChange(this.disables.get(i), false);
        }
        this.disables.clear();
    }

    public synchronized boolean pending() {
        return !this.enables.isEmpty() || !this.disables.isEmpty();
    }

    public synchronized void clear() {
        this.enables.clear();
        this.disables.clear();
    }

    public static interface Lifecycle<T> {
        public boolean enabled(T var1);

        public boolean cancelDisable(T var1);

        public void mark(T var1, boolean var2);

        public void notifyChange(T var1, boolean var2);

        public void beforeDisableBatch();
    }
}

