import dev.slinky.client.ClientContext;
import dev.slinky.config.*;
import dev.slinky.module.*; import dev.slinky.module.Module;
import dev.slinky.setting.*;
import java.nio.file.*;
import java.util.*;

public class Integ {
    public static void main(String[] a) throws Throwable {
        ModuleManager mm = new ModuleManager(new ClientContext(null));
        CoreModules.register(mm);
        System.out.println("modules: " + mm.all().size());
        int ctl = 0;
        for (Module m : mm.all()) {
            try { ctl += RecoveredUiLayout.controls(m).size(); m.visibleSettings(); } catch (Throwable t) { System.out.println("UI FAIL " + m.getName() + " " + t); }
            // every setting must be reachable by some variant? (informational)
        }
        System.out.println("controls: " + ctl);
        // all settings: set a value, encode, decode round trip
        Random r = new Random(5); int bad = 0;
        for (Module m : mm.all()) for (Setting<?> s : m.getSettings()) {
            try {
                if (s instanceof NumberSetting) { NumberSetting n = (NumberSetting) s; double v = n.getMinimum() + r.nextDouble() * (n.getMaximum() - n.getMinimum()); n.loadNumber(v); double before = n.doubleValue(); var enc = SettingCodec.encode(s); n.loadNumber(n.getMinimum()); SettingCodec.decode(s, enc); if (Math.abs(n.doubleValue() - before) > 1e-6) { bad++; System.out.println("NUM RT " + m.getName() + "." + s.getKey() + " " + before + " -> " + n.doubleValue()); } }
                else if (s instanceof RangeSetting) { RangeSetting rs = (RangeSetting) s; double lo = rs.minimum() + r.nextDouble() * (rs.maximum() - rs.minimum()) * 0.4, hi = lo + r.nextDouble() * (rs.maximum() - lo); rs.set(new RangeSetting.Value(lo, hi)); var b = rs.get(); var enc = SettingCodec.encode(s); rs.set(new RangeSetting.Value(rs.minimum(), rs.maximum())); SettingCodec.decode(s, enc); var c = rs.get(); if (Math.abs(b.lower - c.lower) > 1e-6 || Math.abs(b.upper - c.upper) > 1e-6) { bad++; System.out.println("RANGE RT " + m.getName() + "." + s.getKey() + " " + b.lower + "," + b.upper + " -> " + c.lower + "," + c.upper); } }
                else if (s instanceof ChoiceSetting) { ChoiceSetting c = (ChoiceSetting) s; int k = r.nextInt(c.getOptions().size()); c.set(k); var enc = SettingCodec.encode(s); c.set(0); SettingCodec.decode(s, enc); if (c.index() != k) { bad++; System.out.println("CHOICE RT " + m.getName() + "." + s.getKey()); } }
                else if (s instanceof BooleanSetting) { BooleanSetting b = (BooleanSetting) s; b.set(true); var enc = SettingCodec.encode(s); b.set(false); SettingCodec.decode(s, enc); if (!b.isEnabled()) { bad++; System.out.println("BOOL RT " + m.getName() + "." + s.getKey()); } }
            } catch (Throwable t) { bad++; System.out.println("SETTING FAIL " + m.getName() + "." + s.getKey() + " " + s.getClass().getSimpleName() + " " + t); }
        }
        System.out.println("setting round-trip problems: " + bad);
        // config save/load
        Path p = Files.createTempFile("cfg", ".json"); Files.delete(p);
        ConfigStore cs = new ConfigStore(p);
        mm.setPersistence(() -> {});
        try { cs.save(mm); System.out.println("saved " + Files.size(p) + " bytes"); cs.load(mm); System.out.println("loaded ok"); } catch (Throwable t) { t.printStackTrace(System.out); }
    }
}
