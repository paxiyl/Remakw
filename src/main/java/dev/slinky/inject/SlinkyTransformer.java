package dev.slinky.inject;

import dev.slinky.inject.Mappings;
import dev.slinky.inject.Platform;
import dev.slinky.inject.transform.SlinkyPatches;
import org.objectweb.asm.ClassReader;
import org.objectweb.asm.ClassWriter;
import org.objectweb.asm.tree.ClassNode;
import org.objectweb.asm.tree.MethodNode;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.launchwrapper.IClassTransformer;
import net.minecraft.launchwrapper.Launch;

public final class SlinkyTransformer
implements IClassTransformer {
    private final Map<String, SlinkyPatches.ClassEdits> patchesByTarget;
    private int applied;
    private int failed;
    private int warnings;

    public SlinkyTransformer() {
        SlinkyTransformer.loadMappings();
        List<SlinkyPatches.ClassEdits> all = SlinkyPatches.create(true);
        this.patchesByTarget = new HashMap<String, SlinkyPatches.ClassEdits>();
        for (SlinkyPatches.ClassEdits patch : all) {
            String runtime = patch.getRuntimeTarget().replace('/', '.');
            this.patchesByTarget.put(runtime, patch);
        }
        System.setProperty("slinky.patches.installed", "true");
    }

    private static boolean isDeobfuscatedEnvironment() {
        try {
            Object value = Launch.blackboard.get("fml.deobfuscatedEnvironment");
            return value instanceof Boolean && (Boolean)value != false;
        }
        catch (Throwable t) {
            return false;
        }
    }

    private static void loadMappings() {
        boolean deobf = SlinkyTransformer.isDeobfuscatedEnvironment();
        if (!deobf) {
            try (InputStream stream = SlinkyTransformer.class.getResourceAsStream("/dev/slinky/inject/mappings.txt");){
                Mappings.load(stream);
                Platform.log("Loaded " + Mappings.size() + " SRG mappings for Forge runtime");
            }
            catch (IOException e) {
                Platform.log("Failed to load Slinky mappings: " + e);
            }
        } else {
            try {
                Mappings.load(null);
            }
            catch (IOException e) {
                throw new RuntimeException(e);
            }
            Platform.log("Dev environment detected; using identity mappings");
        }
        Platform.initialize(deobf ? Platform.Namespace.NAMED : Platform.Namespace.SRG, null, false);
    }

    public byte[] transform(String name, String transformedName, byte[] basicClass) {
        if (basicClass == null) {
            return null;
        }
        SlinkyPatches.ClassEdits patch = this.patchesByTarget.get(transformedName);
        if (patch == null) {
            return basicClass;
        }
        try {
            return this.applyPatch(patch, basicClass);
        }
        catch (Throwable t) {
            ++this.failed;
            Platform.log("Failed to patch " + transformedName, t);
            return basicClass;
        }
    }

    private byte[] applyPatch(SlinkyPatches.ClassEdits patch, byte[] bytes) {
        ClassNode node = new ClassNode();
        new ClassReader(bytes).accept(node, 0);
        int changes = 0;
        for (SlinkyPatches.MethodEdit edit : patch.edits) {
            MethodNode method = patch.find(node, edit);
            if (method == null) {
                this.warn(patch.target + ": method not found for " + edit.describe());
                continue;
            }
            int points = edit.apply(method);
            if (points == 0) {
                this.warn(patch.target + ": no injection point for " + edit.describe());
            } else if (edit.expected >= 0 && points != edit.expected) {
                this.warn(patch.target + ": " + points + " injection points (expected " + edit.expected + ") for " + edit.describe());
            }
            changes += points;
        }
        if (patch.hasEveryMethodEdits()) {
            int points = patch.applyEveryMethod(node);
            if (points != patch.getEveryMethodExpected()) {
                this.warn(patch.target + ": " + points + " injection points (expected " + patch.getEveryMethodExpected() + ") for " + patch.getEveryMethodLabel());
            }
            changes += points;
        }
        if (changes == 0) {
            return bytes;
        }
        ForgeClassWriter writer = new ForgeClassWriter(3);
        node.accept(writer);
        ++this.applied;
        Platform.log("Patched " + patch.target + " (" + changes + " injection points)");
        return writer.toByteArray();
    }

    private void warn(String message) {
        ++this.warnings;
        Platform.log("WARN " + message);
    }

    static final class ForgeClassWriter
    extends ClassWriter {
        ForgeClassWriter(int flags) {
            super(flags);
        }

        @Override
        protected String getCommonSuperClass(String first, String second) {
            ClassLoader loader = Thread.currentThread().getContextClassLoader();
            if (loader == null) {
                loader = ForgeClassWriter.class.getClassLoader();
            }
            try {
                Class<?> a = Class.forName(first.replace('/', '.'), false, loader);
                Class<?> b = Class.forName(second.replace('/', '.'), false, loader);
                if (a.isAssignableFrom(b)) {
                    return first;
                }
                if (b.isAssignableFrom(a)) {
                    return second;
                }
                if (a.isInterface() || b.isInterface()) {
                    return "java/lang/Object";
                }
                while (!(a = a.getSuperclass()).isAssignableFrom(b)) {
                }
                return a.getName().replace('.', '/');
            }
            catch (Throwable t) {
                return "java/lang/Object";
            }
        }
    }
}

