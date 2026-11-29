import org.objectweb.asm.*;
import org.objectweb.asm.commons.*;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;

public class Remap {
    public static void main(String[] a) throws Exception {
        Map<String,String> cls = new HashMap<>(), fld = new HashMap<>(), mth = new HashMap<>();
        for (String l : Files.readAllLines(Paths.get(a[0]))) {
            String[] p = l.split(" ");
            switch (p[0]) {
                case "CL:": cls.put(p[1], p[2]); break;
                case "FD:": fld.put(p[1], p[2].substring(p[2].lastIndexOf('/') + 1)); break;
                case "MD:": mth.put(p[1] + " " + p[2], p[3].substring(p[3].lastIndexOf('/') + 1)); break;
            }
        }
        Remapper r = new Remapper() {
            public String map(String n) { String m = cls.get(n); return m != null ? m : n; }
            public String mapFieldName(String o, String n, String d) { String m = fld.get(o + "/" + n); return m != null ? m : n; }
            public String mapMethodName(String o, String n, String d) { String m = mth.get(o + "/" + n + " " + d); return m != null ? m : n; }
        };
        try (ZipInputStream in = new ZipInputStream(new FileInputStream(a[1]));
             ZipOutputStream out = new ZipOutputStream(new FileOutputStream(a[2]))) {
            ZipEntry e;
            while ((e = in.getNextEntry()) != null) {
                if (e.isDirectory() || e.getName().startsWith("META-INF")) continue;
                byte[] data = in.readAllBytes();
                if (e.getName().endsWith(".class")) {
                    ClassReader cr = new ClassReader(data);
                    ClassWriter cw = new ClassWriter(0);
                    cr.accept(new RemappingClassAdapter(cw, r) {
                        public void visitInnerClass(String name, String outer, String inner, int access) {
                            String mn = r.map(name);
                            String in2 = inner;
                            if (inner != null) { int i = mn.lastIndexOf('$'); if (i >= 0) in2 = mn.substring(i + 1); }
                            super.visitInnerClass(name, outer, in2, access);
                        }
                    }, ClassReader.EXPAND_FRAMES);
                    String nn = r.map(cr.getClassName()) + ".class";
                    out.putNextEntry(new ZipEntry(nn)); out.write(cw.toByteArray());
                } else { out.putNextEntry(new ZipEntry(e.getName())); out.write(data); }
                out.closeEntry();
            }
        }
    }
}
