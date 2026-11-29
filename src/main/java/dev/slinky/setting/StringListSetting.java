package dev.slinky.setting;

import dev.slinky.setting.Setting;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.function.UnaryOperator;

public final class StringListSetting
extends Setting<List<String>> {
    private UnaryOperator<List<String>> normalizer;

    public void normalizeWith(UnaryOperator<List<String>> normalizer) {
        this.normalizer = normalizer;
        boolean configured = this.isConfigured();
        this.set(this.get());
        if (!configured) {
            this.markUnconfigured();
        }
    }

    public StringListSetting(String key, String label, List<String> initialValue) {
        super(key, label, new ArrayList<String>(initialValue));
        this.set(initialValue);
    }

    public List<String> values() {
        return (List)this.get();
    }

    @Override
    public synchronized void restoreSaved() {
        this.set(Collections.emptyList());
    }

    public boolean containsIgnoreCase(String candidate) {
        for (Object _value : (List)this.get()) {
            String value = (String)_value;
            if (!value.equalsIgnoreCase(candidate)) continue;
            return true;
        }
        return false;
    }

    @Override
    public String format() {
        StringBuilder result = new StringBuilder();
        for (Object _value : (List)this.get()) {
            String value = (String)_value;
            if (result.length() > 0) {
                result.append(',');
            }
            result.append(value);
        }
        return result.toString();
    }

    @Override
    protected List<String> parse(String text) {
        ArrayList<String> values = new ArrayList<String>();
        if (text.trim().isEmpty()) {
            return values;
        }
        for (String field : text.split(",", -1)) {
            String value = field.trim();
            if (value.isEmpty()) continue;
            values.add(value);
        }
        return values;
    }

    @Override
    protected List<String> requireValid(List<String> value) {
        super.requireValid(value);
        return Collections.unmodifiableList(new ArrayList<String>(this.normalizer == null ? value : (Collection)this.normalizer.apply(value)));
    }
}

