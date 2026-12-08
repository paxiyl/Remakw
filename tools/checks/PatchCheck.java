import dev.slinky.inject.Mappings;
import dev.slinky.inject.transform.SlinkyPatches;
import org.objectweb.asm.*;
import org.objectweb.asm.tree.*;
import java.io.*;
import java.util.*;
import java.util.zip.*;

public class PatchCheck {
    static Map<String, byte[]> classes = new HashMap<>();
    static void loadJar(String p) throws Exception {
        try (ZipFile z = new ZipFile(p)) {
            for (Enumeration<? extends ZipEntry> e = z.entries(); e.hasMoreElements();) {
                ZipEntry en = e.nextElement();
                if (en.getName().endsWith(".class")) classes.put(en.getName().substring(0, en.getName().length() - 6), z.getInputStream(en).readAllBytes());
            }
        }
    }
    public static void main(String[] a) throws Exception {
        loadJar(a[0]); loadJar(a[1]);
        try (InputStream in = new FileInputStream(a[2])) { Mappings.load(in); }
        Mappings.setHierarchyProvider(n -> {
            byte[] b = classes.get(n);
            if (b == null) return null;
            ClassReader cr = new ClassReader(b);
            String[] itf = cr.getInterfaces();
            String[] r = new String[itf.length + 1];
            r[0] = cr.getSuperName();
            System.arraycopy(itf, 0, r, 1, itf.length);
            return r;
        });
        int bad = 0;
        for (SlinkyPatches.ClassEdits p : SlinkyPatches.create(true)) {
            String rt = p.getRuntimeTarget();
            byte[] b = classes.get(rt);
            if (b == null) { System.out.println("MISSING CLASS " + p.target + " -> " + rt); bad++; continue; }
            ClassNode node = new ClassNode();
            new ClassReader(b).accept(node, 0);
            for (SlinkyPatches.MethodEdit e : p.edits) {
                MethodNode m = p.find(node, e);
                if (m == null) { System.out.println("NO METHOD " + p.target + " " + e.describe()); bad++; continue; }
                int pts = e.apply(m);
                String st = (pts == 0 || (e.expected >= 0 && pts != e.expected)) ? "  <-- MISMATCH" : "";
                if (!st.isEmpty()) bad++;
                System.out.println(String.format("%-60s %-25s pts=%d exp=%d%s", p.target.substring(p.target.lastIndexOf('/')+1), e.name, pts, e.expected, st));
            }
            if (p.hasEveryMethodEdits()) {
                int pts = p.applyEveryMethod(node);
                String st = pts != p.getEveryMethodExpected() ? "  <-- MISMATCH" : "";
                if (!st.isEmpty()) bad++;
                System.out.println(String.format("%-60s %-25s pts=%d exp=%d%s", p.target.substring(p.target.lastIndexOf('/')+1), "<everyMethod>", pts, p.getEveryMethodExpected(), st));
            }
            ClassWriter cw = new ClassWriter(ClassWriter.COMPUTE_MAXS);
            node.accept(cw); // sanity: writes
        }
        System.out.println("PROBLEMS: " + bad);
    }
}
