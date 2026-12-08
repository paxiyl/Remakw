package dev.slinky.setting;

/** A clickable button row: it holds no value, clicking runs the action. */
public final class ActionSetting
extends Setting<Boolean> {
    private final Runnable action;

    public ActionSetting(String key, String label, Runnable action) {
        super(key, label, Boolean.FALSE);
        this.action = action;
    }

    public void trigger() {
        if (this.action != null) {
            this.action.run();
        }
    }

    @Override
    public String format() {
        return "button";
    }

    @Override
    protected Boolean parse(String text) {
        return Boolean.FALSE;
    }
}
