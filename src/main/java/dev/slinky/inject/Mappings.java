package dev.slinky.inject;

import dev.slinky.inject.Platform;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;

public final class Mappings {
    public static final String RESOURCE = "/dev/slinky/inject/mappings.txt";
    private static final Map<String, String> classes = new HashMap<String, String>();
    private static final Map<String, String> classesReverse = new HashMap<String, String>();
    private static final Map<String, String> fields = new HashMap<String, String>();
    private static final Map<String, String> methods = new HashMap<String, String>();
    private static final Map<String, String> methodsByParameters = new HashMap<String, String>();
    private static boolean identity = true;
    private static HierarchyProvider hierarchy = Mappings::runtimeSupertypes;

    private Mappings() {
    }

    public static void load(InputStream stream) throws IOException {
        classes.clear();
        classesReverse.clear();
        fields.clear();
        methods.clear();
        methodsByParameters.clear();
        boolean bl = identity = stream == null;
        if (stream != null) {
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8));){
                String line;
                while ((line = reader.readLine()) != null) {
                    String var5;
                    String[] columns = line.split("\t");
                    switch (var5 = columns[0]) {
                        case "CL": {
                            classes.put(columns[1], columns[2]);
                            classesReverse.put(columns[2], columns[1]);
                            break;
                        }
                        case "FD": {
                            fields.put(columns[1] + '.' + columns[2], columns[3]);
                            break;
                        }
                        case "MD": {
                            methods.put(columns[1] + '.' + columns[2] + columns[3], columns[4]);
                            methodsByParameters.put(columns[1] + '.' + columns[2] + columns[3].substring(0, columns[3].indexOf(41) + 1), columns[4]);
                        }
                    }
                }
            }
        }
    }

    public static void setHierarchyProvider(HierarchyProvider provider) {
        hierarchy = provider;
    }

    public static boolean isIdentity() {
        return identity;
    }

    public static int size() {
        return classes.size() + fields.size() + methods.size();
    }

    public static String mapClass(String namedInternalName) {
        String outer;
        if (identity) {
            return namedInternalName;
        }
        String mapped = classes.get(namedInternalName);
        if (mapped != null) {
            return mapped;
        }
        int inner = namedInternalName.lastIndexOf(36);
        if (inner > 0 && (outer = classes.get(namedInternalName.substring(0, inner))) != null) {
            return outer + namedInternalName.substring(inner);
        }
        return namedInternalName;
    }

    public static String unmapClass(String runtimeInternalName) {
        if (identity) {
            return runtimeInternalName;
        }
        String named = classesReverse.get(runtimeInternalName);
        return named != null ? named : runtimeInternalName;
    }

    public static String mapClassBinary(String namedBinaryName) {
        return Mappings.mapClass(namedBinaryName.replace('.', '/')).replace('/', '.');
    }

    public static String getNamedName(Class<?> runtimeClass) {
        return Mappings.unmapClass(runtimeClass.getName().replace('.', '/')).replace('/', '.');
    }

    public static String mapDescriptor(String namedDescriptor) {
        if (identity) {
            return namedDescriptor;
        }
        StringBuilder builder = new StringBuilder(namedDescriptor.length());
        int index = 0;
        while (index < namedDescriptor.length()) {
            char c = namedDescriptor.charAt(index);
            if (c == 'L') {
                int end = namedDescriptor.indexOf(59, index);
                builder.append('L').append(Mappings.mapClass(namedDescriptor.substring(index + 1, end))).append(';');
                index = end + 1;
                continue;
            }
            builder.append(c);
            ++index;
        }
        return builder.toString();
    }

    public static String mapField(String namedOwner, String namedName) {
        if (identity) {
            return namedName;
        }
        String direct = fields.get(namedOwner + '.' + namedName);
        if (direct != null) {
            return direct;
        }
        for (String type : Mappings.walkSupertypes(namedOwner)) {
            String mapped = fields.get(type + '.' + namedName);
            if (mapped == null) continue;
            return mapped;
        }
        return namedName;
    }

    public static String mapMethod(String namedOwner, String namedName, String namedDescriptor) {
        if (!identity && !namedName.startsWith("<")) {
            String direct = methods.get(namedOwner + '.' + namedName + namedDescriptor);
            if (direct != null) {
                return direct;
            }
            for (String type : Mappings.walkSupertypes(namedOwner)) {
                String mapped = methods.get(type + '.' + namedName + namedDescriptor);
                if (mapped == null) continue;
                return mapped;
            }
            return namedName;
        }
        return namedName;
    }

    public static String mapMethodByParameters(String namedOwner, String namedName, String namedParameters) {
        if (!identity && !namedName.startsWith("<")) {
            String direct = methodsByParameters.get(namedOwner + '.' + namedName + namedParameters);
            if (direct != null) {
                return direct;
            }
            for (String type : Mappings.walkSupertypes(namedOwner)) {
                String mapped = methodsByParameters.get(type + '.' + namedName + namedParameters);
                if (mapped == null) continue;
                return mapped;
            }
            return namedName;
        }
        return namedName;
    }

    public static String unmapDescriptor(String runtimeDescriptor) {
        if (identity) {
            return runtimeDescriptor;
        }
        StringBuilder builder = new StringBuilder(runtimeDescriptor.length());
        int index = 0;
        while (index < runtimeDescriptor.length()) {
            char c = runtimeDescriptor.charAt(index);
            if (c == 'L') {
                int end = runtimeDescriptor.indexOf(59, index);
                builder.append('L').append(Mappings.unmapClass(runtimeDescriptor.substring(index + 1, end))).append(';');
                index = end + 1;
                continue;
            }
            builder.append(c);
            ++index;
        }
        return builder.toString();
    }

    private static Iterable<String> walkSupertypes(String namedOwner) {
        HashSet<String> visited = new HashSet<String>();
        ArrayDeque<String> queue = new ArrayDeque<String>();
        ArrayList<String> result = new ArrayList<String>();
        queue.add(Mappings.mapClass(namedOwner));
        while (!queue.isEmpty()) {
            String[] supertypes;
            String runtime = (String)queue.poll();
            if (!visited.add(runtime) || (supertypes = hierarchy.getSupertypes(runtime)) == null) continue;
            for (String supertype : supertypes) {
                if (supertype == null || visited.contains(supertype)) continue;
                result.add(Mappings.unmapClass(supertype));
                queue.add(supertype);
            }
        }
        return result;
    }

    private static String[] runtimeSupertypes(String runtimeInternalName) {
        try {
            Class<?> type = Class.forName(runtimeInternalName.replace('/', '.'), false, Platform.getGameClassLoader());
            Class<?>[] interfaces = type.getInterfaces();
            String[] result = new String[interfaces.length + 1];
            result[0] = type.getSuperclass() == null ? null : type.getSuperclass().getName().replace('.', '/');
            for (int i = 0; i < interfaces.length; ++i) {
                result[i + 1] = interfaces[i].getName().replace('.', '/');
            }
            return result;
        }
        catch (Throwable var5) {
            return null;
        }
    }

    public static interface HierarchyProvider {
        public String[] getSupertypes(String var1);
    }
}

