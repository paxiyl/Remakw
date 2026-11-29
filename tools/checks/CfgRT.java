import dev.slinky.client.ClientContext;
import dev.slinky.config.*;
import dev.slinky.module.*;
import dev.slinky.module.Module;
import dev.slinky.setting.*;
import java.nio.file.*;
import java.util.*;

public class CfgRT {
    static String dump(Setting<?> s) {
        if (s instanceof NumberSetting) return String.valueOf(((NumberSetting) s).floatValue());
        if (s instanceof RangeSetting) { RangeSetting.Value v = ((RangeSetting) s).get(); return (float) v.lower + ".." + (float) v.upper; }
        if (s instanceof ChoiceSetting) return String.valueOf(((ChoiceSetting) s).index());
        if (s instanceof BooleanSetting) return String.valueOf(((BooleanSetting) s).isEnabled());
        if (s instanceof ColorSetting) { ColorSetting.Value c = ((ColorSetting) s).get(); return c.red + "," + c.green + "," + c.blue; }
        return String.valueOf(s.get());
    }
    static ModuleManager fresh() throws Exception { ModuleManager mm = new ModuleManager(new ClientContext(null)); CoreModules.register(mm); mm.setPersistence(() -> {}); return mm; }
    public static void main(String[] a) throws Throwable {
        Random r = new Random(3);
        ModuleManager A = fresh();
        for (Module m : A.all()) {
            for (Setting<?> s : m.getSettings()) {
                if (s instanceof NumberSetting) { NumberSetting n = (NumberSetting) s; n.loadNumber(n.getMinimum() + r.nextDouble() * (n.getMaximum() - n.getMinimum())); }
                else if (s instanceof RangeSetting) { RangeSetting rs = (RangeSetting) s; double lo = rs.minimum() + r.nextDouble() * (rs.maximum() - rs.minimum()) * 0.5; rs.set(new RangeSetting.Value(lo, lo + (rs.maximum() - lo) * r.nextDouble())); }
                else if (s instanceof ChoiceSetting) ((ChoiceSetting) s).set(r.nextInt(((ChoiceSetting) s).getOptions().size()));
                else if (s instanceof BooleanSetting) ((BooleanSetting) s).set(r.nextBoolean());
                else if (s instanceof ColorSetting) ((ColorSetting) s).set(new ColorSetting.Value(r.nextFloat(), r.nextFloat(), r.nextFloat()));
                else if (s instanceof StringListSetting) ((StringListSetting) s).set(new ArrayList<>(Arrays.asList("a", "b")));
            }
            m.setBinding(r.nextInt(5) == 0 ? 0 : 26 + r.nextInt(26)); m.setHoldBinding(r.nextBoolean());
        }
        int en = 0;
        for (Module m : A.all()) if (r.nextInt(3) == 0) { try { A.setEnabled(m, true, false); en++; } catch (IllegalArgumentException e) { System.out.println("enable fail " + m.getName() + " " + e.getMessage()); } }
        try { A.applyPendingChanges(); } catch (NullPointerException ignore) {}
        Path p = Files.createTempFile("cfg", ".json"); Files.delete(p);
        ConfigStore cs = new ConfigStore(p); cs.save(A);
        System.out.println("saved " + Files.size(p) + " bytes, requested enable " + en);
        ModuleManager B = fresh(); new ConfigStore(p).load(B); try { B.applyPendingChanges(); } catch (NullPointerException ignore) {}
        int diff = 0;
        for (Module m : A.all()) { Module n = B.find(m.getId());
            if (m.isEnabled() != n.isEnabled()) { diff++; System.out.println("ENABLED differs " + m.getName() + " " + m.isEnabled() + " vs " + n.isEnabled() + " flags=" + m.descriptorFlags()); }
            if (m.getBinding() != n.getBinding() || m.isHoldBinding() != n.isHoldBinding()) { diff++; System.out.println("BINDING differs " + m.getName() + " " + m.getBinding() + "/" + m.isHoldBinding() + " vs " + n.getBinding() + "/" + n.isHoldBinding() + " flags=" + m.descriptorFlags()); }
            for (Setting<?> s : m.getSettings()) { Setting<?> t = n.findSetting(s.getKey()); if (!dump(s).equals(dump(t)) || s.isConfigured() != t.isConfigured()) { diff++; System.out.println("SETTING differs " + m.getName() + "." + s.getKey() + " " + dump(s) + "/" + s.isConfigured() + " vs " + dump(t) + "/" + t.isConfigured()); } }
        }
        System.out.println("differences: " + diff);
    }
}
