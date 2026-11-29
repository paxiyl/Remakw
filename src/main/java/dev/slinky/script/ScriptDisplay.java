package dev.slinky.script;

import java.util.Locale;

/** Number formatting shared by the script card UI and the slider accessors. */
public final class ScriptDisplay {
    private ScriptDisplay() {
    }

    public static String number(double value) {
        if (value == Math.rint(value) && Math.abs(value) < 1.0E9) {
            return String.valueOf((long) value);
        }
        String text = String.format(Locale.ROOT, "%.2f", value);
        if (text.contains(".")) {
            text = text.replaceAll("0+$", "").replaceAll("\\.$", "");
        }
        return text;
    }
}
