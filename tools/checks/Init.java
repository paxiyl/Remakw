import dev.slinky.client.ClientContext;
import dev.slinky.config.*;
import dev.slinky.module.*;
import dev.slinky.module.Module;
import dev.slinky.setting.*;
public class Init { public static void main(String[] a) throws Throwable {
  ModuleManager mm = new ModuleManager(new ClientContext(null)); CoreModules.register(mm);
  System.out.println("applied " + InitialSettings.applyMissing(mm));
  int un = 0; for (Module m : mm.all()) for (Setting<?> s : m.getSettings()) if (!s.isConfigured()) { un++; System.out.println("unconfigured: " + m.getName() + "." + s.getKey() + " " + s.getClass().getSimpleName()); }
  System.out.println("unconfigured=" + un);
  // can every module be enabled given initial values (validateSettings)?
  for (Module m : mm.all()) { try { mm.requestEnabled(m, true); } catch (IllegalArgumentException e) { System.out.println("cannot enable " + m.getName() + ": " + e.getMessage()); } }
} }
