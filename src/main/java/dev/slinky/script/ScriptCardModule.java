package dev.slinky.script;

import dev.slinky.module.Module;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.RecoveredUiLayout;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Base of everything shown as a card on the Scripts tab (the Manager and every loaded script). */
public abstract class ScriptCardModule extends Module {
    protected final List<RecoveredUiLayout.Control> controls = new ArrayList<RecoveredUiLayout.Control>();

    protected ScriptCardModule(String id, String name, String description) {
        super(id, name, description, ModuleCategory.SCRIPTS);
    }

    /** What the card's expanded body shows, in order. */
    public List<RecoveredUiLayout.Control> controls() {
        return Collections.unmodifiableList(this.controls);
    }

    public boolean hasControls() {
        return !this.controls.isEmpty();
    }

    /** Line shown under the card title. */
    public String subtitle() {
        return this.getDescription() == null ? "" : this.getDescription();
    }

    /** Text appended after a slider value (for example "ms"); empty when none. */
    public String suffix(dev.slinky.setting.Setting<?> setting) {
        return "";
    }

    /** True when the setting is a key-bind row (a number holding a key code). */
    public boolean isKey(dev.slinky.setting.Setting<?> setting) {
        return false;
    }

    /** Throws IllegalArgumentException when the card must not be switched on. */
    public void validateEnable() {
    }

    @Override
    public int metadataCategory() {
        return 6;
    }
}
