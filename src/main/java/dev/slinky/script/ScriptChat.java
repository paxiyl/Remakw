package dev.slinky.script;

import net.minecraft.event.ClickEvent;
import net.minecraft.event.HoverEvent;
import net.minecraft.util.ChatComponentText;
import net.minecraft.util.ChatStyle;

/** Small chat helpers shared by the script engine ('&' colour codes, like OpenB4's Chat). */
public final class ScriptChat implements Defaults {
    public static final String PREFIX = "&7[&bSlinky&7]&r";

    private ScriptChat() {
    }

    public static String color(String text) {
        return text == null ? "" : text.replace('&', '\u00a7');
    }

    public static String strip(String text) {
        if (text == null) {
            return "";
        }
        StringBuilder out = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); ++i) {
            char c = text.charAt(i);
            if ((c == '\u00a7' || c == '&') && i + 1 < text.length() && "0123456789abcdefklmnor".indexOf(Character.toLowerCase(text.charAt(i + 1))) >= 0) {
                ++i;
                continue;
            }
            out.append(c);
        }
        return out.toString();
    }

    public static void raw(String message) {
        if (mc.field_71439_g != null) {
            mc.field_71439_g.func_145747_a(new ChatComponentText(color(message)));
        }
    }

    public static void suggest(String message, String hover, String suggestion) {
        if (mc.field_71439_g == null) {
            return;
        }
        ChatComponentText text = new ChatComponentText(color(message));
        ChatStyle style = new ChatStyle();
        style.func_150209_a(new HoverEvent(HoverEvent.Action.SHOW_TEXT, new ChatComponentText(color(hover))));
        style.func_150241_a(new ClickEvent(ClickEvent.Action.SUGGEST_COMMAND, suggestion));
        mc.field_71439_g.func_145747_a(text.func_150255_a(style));
    }

    public static void print(String message) {
        raw(PREFIX + " " + message);
    }
}
