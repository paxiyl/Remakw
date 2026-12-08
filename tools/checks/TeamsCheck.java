import dev.slinky.module.impl.TeamsModule;

/** Colour parsing behind Teams: plain names have no colour, formatted ones give the last code. */
public class TeamsCheck {
    static int bad = 0;
    static void eq(String what, char got, char exp) { if (got != exp) { bad++; System.out.println(what + " got " + got + " expected " + exp); } }
    public static void main(String[] a) {
        eq("plain Steve", TeamsModule.trailingColor("Steve"), 'f');
        eq("plain Alex", TeamsModule.trailingColor("Alex"), 'f');
        eq("red Steve", TeamsModule.trailingColor("§cSteve"), 'c');
        eq("two codes", TeamsModule.trailingColor("§aA§cB"), 'c');
        eq("reset", TeamsModule.trailingColor("§cSteve§r"), 'f');
        eq("bold then colour", TeamsModule.trailingColor("§l§9Bob"), '9');
        eq("empty", TeamsModule.trailingColor(""), 'f');
        eq("prefix [R]", TeamsModule.prefixColor("§c[R] "), 'c');
        eq("prefix mixed", TeamsModule.prefixColor("§7[§cRED§7] "), 'c');
        eq("prefix none", TeamsModule.prefixColor("Steve"), '\u0000');
        System.out.println("bad=" + bad);
    }
}
