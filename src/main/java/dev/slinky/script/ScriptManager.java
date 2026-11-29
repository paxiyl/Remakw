package dev.slinky.script;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.net.URL;
import java.net.URLClassLoader;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.tools.JavaCompiler;
import javax.tools.ToolProvider;

/** Loads, compiles and tracks scripts (port of OpenB4's ScriptManager onto the ScriptHost interface). */
public final class ScriptManager {
    public static final String EXTENSION = ".java";
    public static final String MANAGER_NAME = "Manager";
    public static final String TEMP_PATH = System.getProperty("java.io.tmpdir") + File.separator + "dmvk7zda.3ep";
    public static final File tempDir = new File(TEMP_PATH);
    public static final String BASE_CLASS = ScriptApi.class.getName();
    public static final Class<?> baseClass = ScriptApi.class;

    public static final List<String> IMPORTS = Arrays.asList("java.awt.Color", "java.util.List", "java.util.ArrayList",
            "java.util.Arrays", "java.util.Map", "java.util.HashMap", "java.util.HashSet",
            "java.util.concurrent.ConcurrentHashMap", "java.util.LinkedHashMap", "java.util.LinkedList",
            "java.util.Collections", "java.util.Iterator", "java.util.Comparator", "java.util.concurrent.atomic.AtomicBoolean",
            "java.util.concurrent.atomic.AtomicInteger", "java.util.concurrent.atomic.AtomicLong", "java.util.Random",
            "java.util.regex.Pattern", "java.util.regex.Matcher");
    public static final HashSet<String> BLOCKED = new HashSet<String>(Arrays.asList("getClass", ".getSuperclass",
            ".getStackTrace", "ClassLoader(", ".getDeclaredField", ".getField", "ProcessBuilder:", ".getDeclaredMethod",
            "java.", "Package:", "Package.", "sun.", "Runtime.", "System.", "Class:", "Runtime:", "System:", "Class.",
            "com.", ".getConstructor", "printStackTrace", ".getMethod", "Thread:", "jdk.", ".getDeclaredConstructor",
            "ClassLoader:", ".getPackage", "StackWalker:", "javax.", "ClassLoader.", "StackWalker.", "Thread.",
            "ProcessBuilder("));

    public static final Map<Script, ScriptHandle> scripts = new LinkedHashMap<Script, ScriptHandle>();
    public static final HashMap<String, String> classNames = new HashMap<String, String>();
    public static final List<Object[]> pendingSettings = new ArrayList<Object[]>();
    public static ScriptEvents events;
    private static String lastGroup = "";
    public static boolean loading;
    public static int loadedCount;
    public static int removedCount;
    private static boolean firstLoad = true;
    private static boolean recompileFirst = true;
    private static ScriptHost host;
    private static JavaCompiler compiler;
    private static boolean compilerResolved;
    private static boolean usingEcj;

    private ScriptManager() {
    }

    public static void setHost(ScriptHost value) {
        host = value;
    }

    public static ScriptHost host() {
        if (host == null) {
            throw new IllegalStateException("Script host is not installed");
        }
        return host;
    }

    public static String uid() {
        return host == null ? "506" : host.uid();
    }

    public static String classpath() {
        return host == null ? null : host.compileClasspath();
    }

    public static boolean usingEcj() {
        compiler();
        return usingEcj;
    }

    /** The system compiler, or an ECJ jar dropped next to the scripts folder (for runtimes without a JDK). */
    public static synchronized JavaCompiler compiler() {
        if (compilerResolved) {
            return compiler;
        }
        compilerResolved = true;
        try {
            compiler = ToolProvider.getSystemJavaCompiler();
        } catch (Throwable ignored) {
            compiler = null;
        }
        if (compiler == null) {
            compiler = findEcj();
            usingEcj = compiler != null;
        }
        return compiler;
    }

    public static File ecjDirectory() {
        File scripts = host().scriptsDirectory();
        File parent = scripts.getAbsoluteFile().getParentFile();
        return new File(parent == null ? scripts : parent, "lib");
    }

    /** Resource path of an ecj jar packed inside the client at build time (optional). */
    public static final String BUNDLED_ECJ = "/dev/slinky/script/ecj.jar";

    /** Unpacks the ecj jar shipped inside the client into the lib folder (once, or when its size changed). */
    private static void extractBundledEcj() {
        try (java.io.InputStream in = host().openResource(BUNDLED_ECJ)) {
            if (in == null) {
                return;
            }
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] buffer = new byte[65536];
            int n;
            while ((n = in.read(buffer)) != -1) {
                out.write(buffer, 0, n);
            }
            File target = new File(ecjDirectory(), "ecj-bundled.jar");
            if (target.isFile() && target.length() == out.size()) {
                return;
            }
            ecjDirectory().mkdirs();
            java.nio.file.Files.write(target.toPath(), out.toByteArray());
        } catch (Throwable ignored) {
        }
    }

    private static JavaCompiler findEcj() {
        extractBundledEcj();
        try {
            File[] jars = ecjDirectory().listFiles();
            if (jars == null) {
                return null;
            }
            ArrayList<URL> urls = new ArrayList<URL>();
            for (File jar : jars) {
                String name = jar.getName().toLowerCase();
                if (jar.isFile() && name.endsWith(".jar") && (name.startsWith("ecj") || name.startsWith("org.eclipse.jdt"))) {
                    urls.add(jar.toURI().toURL());
                }
            }
            if (urls.isEmpty()) {
                return null;
            }
            URLClassLoader loader = new URLClassLoader(urls.toArray(new URL[0]), ScriptManager.class.getClassLoader());
            Class<?> type = Class.forName("org.eclipse.jdt.internal.compiler.tool.EclipseCompiler", true, loader);
            return (JavaCompiler) type.getDeclaredConstructor().newInstance();
        } catch (Throwable failure) {
            return null;
        }
    }

    public static String compilerProblem() {
        return "&cCompiler error, JDK not found! Install a JDK, or put an ecj jar in &7" + ecjDirectory().getPath();
    }

    public static boolean isValidName(String string) {
        if (string.isEmpty()) {
            return false;
        }
        if (string.length() > 14) {
            host().print("&7Script &b" + string + "&7 blocked, name &ctoo long&7!");
            return false;
        }
        if (host().conflictsWithBuiltIn(string)) {
            host().print("&7Script &b" + string + "&7 blocked, &cconflicting &7module name!");
            return false;
        }
        for (char c : string.toCharArray()) {
            if (Character.isLetterOrDigit(c) || c == '_' || c == '-') continue;
            host().print("&7Script &b" + string + "&7 blocked, &cinvalid characters&7!");
            return false;
        }
        return true;
    }

    /** Adds a group header the first time a registerX call names a new group. */
    public static void groupHeader(String group) {
        if (group != null && !group.isEmpty() && !group.equals(lastGroup)) {
            lastGroup = group;
            pendingSettings.add(new Object[]{4, group});
        }
    }

    public static void startGroup(String group) {
        lastGroup = "";
        groupHeader(group);
    }

    public static String nameForClass(String className) {
        String name = classNames.get(className);
        return name == null ? "" : name;
    }

    public static void onLoaded(Script script) {
        lastGroup = "";
        ScriptInvoker.call(script, "onLoad");
        ScriptHandle module = scripts.get(script);
        ArrayList<Object[]> settings = new ArrayList<Object[]>(pendingSettings);
        pendingSettings.clear();
        host().registerModule(script, module, settings);
    }

    public static void onDisable(Script script) {
        if (events != null) {
            boolean none = true;
            for (Map.Entry<Script, ScriptHandle> entry : scripts.entrySet()) {
                if (entry.getKey() == script || !entry.getValue().isEnabled()) continue;
                none = false;
                break;
            }
            if (none) {
                events = null;
                ScriptInvoker.callStatic(baseClass, "protected_resetCache", Void.TYPE, false);
            }
        }
        ScriptInvoker.call(script, "onDisable");
    }

    public static void onEnable(Script script) {
        if (events == null) {
            ScriptInvoker.callStatic(baseClass, "protected_setupCache", Void.TYPE);
            events = new ScriptEvents();
        }
        ScriptInvoker.call(script, "onEnable");
    }

    public static Script load(File file) {
        if (file.getName().startsWith("_") || !file.getName().endsWith(EXTENSION)) {
            return null;
        }
        String name = file.getName().substring(0, file.getName().length() - EXTENSION.length());
        if (!isValidName(name)) {
            return null;
        }
        StringBuilder stringBuilder = new StringBuilder();
        boolean encrypted = false;
        String trailer = null;
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8))) {
            List<String> lines = new ArrayList<String>();
            String line;
            while ((line = reader.readLine()) != null) {
                if (line.contains("decrypt - \"")) {
                    String payload = ScriptCrypto.decryptLine(line);
                    if (payload != null) {
                        String t = ScriptCrypto.trailer(payload);
                        payload = ScriptCrypto.source(payload);
                        if (payload != null) {
                            encrypted = true;
                            trailer = t;
                            lines = Arrays.asList(payload.split("\n"));
                            break;
                        }
                    }
                }
                lines.add(line);
            }
            for (String s : lines) {
                stringBuilder.append(s).append('\n');
            }
        } catch (Exception exception) {
        }
        if (stringBuilder.length() == 0) {
            return null;
        }
        String source = stringBuilder.toString();
        if (!ScriptText.isSafe(source, encrypted)) {
            host().print("&7Script &b" + name + "&7 blocked, &cunsafe code&7 detected!");
            return null;
        }
        Script script = null;
        String hash = ScriptCrypto.md5(name + source);
        for (Map.Entry<Script, ScriptHandle> entry : scripts.entrySet()) {
            if (!entry.getKey().hash.equals(hash)) continue;
            if (!recompileFirst) {
                script = entry.getKey();
                host().removeModule(script, entry.getValue());
            } else {
                recompileFirst = false;
            }
            break;
        }
        if (script == null) {
            script = new Script(name);
            script.encrypted = encrypted;
            if (encrypted && !script.deriveNames(trailer)) {
                return null;
            }
            script.loadString = false;
            script.hash = hash;
            script.compile(source);
            classNames.put(script.className, script.name);
        } else {
            script.name = name;
            if (script.loadErrors != null) {
                script.printErrors(script.loadErrors);
            }
        }
        scripts.put(script, host().createModule(script));
        return script;
    }

    public static void reload() {
        removedCount = 0;
        loadedCount = 0;
        if (loading || host == null || compiler() == null) {
            return;
        }
        loading = true;
        try {
            if (firstLoad) {
                firstLoad = false;
                File[] old;
                if (tempDir.exists() && tempDir.isDirectory() && (old = tempDir.listFiles()) != null && old.length > 0) {
                    for (File f : old) {
                        f.delete();
                    }
                }
            }
            File dir = host().scriptsDirectory();
            if (!dir.exists() || !dir.isDirectory()) {
                dir.mkdirs();
                return;
            }
            File[] files = dir.listFiles();
            if (files == null || files.length == 0) {
                if (scripts.isEmpty()) {
                    return;
                }
                Iterator<Map.Entry<Script, ScriptHandle>> it = scripts.entrySet().iterator();
                while (it.hasNext()) {
                    Script script = it.next().getKey();
                    script.unload();
                    classNames.remove(script.className);
                    it.remove();
                    ++removedCount;
                }
                return;
            }
            Arrays.sort(files);
            HashSet<String> seen = new HashSet<String>();
            ArrayList<Script> loaded = new ArrayList<Script>();
            for (File file : files) {
                if (file.isFile() && file.canRead() && !seen.contains(file.getName())) {
                    seen.add(file.getName());
                    Script script = load(file);
                    if (script != null) {
                        loaded.add(script);
                        ++loadedCount;
                    }
                }
            }
            Iterator<Map.Entry<Script, ScriptHandle>> it = scripts.entrySet().iterator();
            while (it.hasNext()) {
                Script script = it.next().getKey();
                if (loaded.contains(script)) continue;
                script.unload();
                classNames.remove(script.className);
                it.remove();
                ++removedCount;
            }
            for (Script script : loaded) {
                onLoaded(script);
            }
        } finally {
            loading = false;
        }
    }
}
