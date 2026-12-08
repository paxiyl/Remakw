import dev.slinky.client.ClientContext;
import dev.slinky.config.*;
import dev.slinky.module.*;
import dev.slinky.module.Module;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;

public class ImportTest {
    public static void main(String[] a) throws Throwable {
        ModuleManager mm = new ModuleManager(new ClientContext(null));
        CoreModules.register(mm);
        Path p = Files.createTempFile("cfg", ".json"); Files.delete(p);
        ConfigStore cs = new ConfigStore(p);
        mm.setPersistence(() -> {});
        cs.saveProfile(mm);
        byte[] raw = Files.readAllBytes(p);   // what /slinky import reads (no trailing NUL)
        System.out.println("file bytes: " + raw.length + " last byte=" + raw[raw.length-1]);
        int n = ConfigStore.importText(mm, raw);
        System.out.println("imported records: " + n);
    }
}
