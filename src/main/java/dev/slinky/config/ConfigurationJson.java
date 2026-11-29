package dev.slinky.config;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import dev.slinky.config.ConfigurationFiles;
import dev.slinky.config.RecoveredJsonJvmServices;
import dev.slinky.config.RecoveredJsonParser;
import dev.slinky.config.RecoveredJsonRuntime;
import java.io.IOException;
import java.util.Map;

public final class ConfigurationJson {
    private ConfigurationJson() {
    }

    public static JsonObject parse(byte[] bytes) throws IOException {
        JsonElement value = ConfigurationJson.parseValue(bytes);
        return value.isJsonObject() ? value.getAsJsonObject() : new JsonObject();
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    public static JsonElement parseValue(byte[] bytes) throws IOException {
        JsonElement var3;
        RecoveredJsonRuntime.Context context = new RecoveredJsonJvmServices().context();
        RecoveredJsonRuntime.Node root = RecoveredJsonParser.parse_4da70(ConfigurationJson.terminated(bytes), context);
        if (root == null) {
            throw new IOException("Invalid configuration bytes at " + context.errorOffset);
        }
        try {
            var3 = ConfigurationJson.value(root);
        }
        finally {
            RecoveredJsonRuntime.deleteTree_4d240(root, context);
        }
        return var3;
    }

    /** The recovered parser reads C strings: callers holding plain byte arrays (import from clipboard or file) get a NUL appended. */
    private static byte[] terminated(byte[] bytes) {
        if (bytes == null) {
            return null;
        }
        for (byte b : bytes) {
            if (b == 0) {
                return bytes;
            }
        }
        return java.util.Arrays.copyOf(bytes, bytes.length + 1);
    }

    private static JsonElement value(RecoveredJsonRuntime.Node node) {
        switch (node.type & 0xFF) {
            case 1: {
                return new JsonPrimitive(Boolean.valueOf(false));
            }
            case 2: {
                return new JsonPrimitive(Boolean.valueOf(true));
            }
            case 8: {
                return new JsonPrimitive((Number)node.valueNumber);
            }
            case 16: {
                return new JsonPrimitive(RecoveredJsonRuntime.utf8CString(node.valueString));
            }
            case 32: {
                JsonArray array = new JsonArray();
                RecoveredJsonRuntime.Node child = node.child;
                while (child != null) {
                    array.add(ConfigurationJson.value(child));
                    child = child.next;
                }
                return array;
            }
            case 64: {
                JsonObject object = new JsonObject();
                RecoveredJsonRuntime.Node child = node.child;
                while (child != null && child.name != null) {
                    String name = RecoveredJsonRuntime.utf8CString(child.name);
                    if (!object.has(name)) {
                        object.add(name, ConfigurationJson.value(child));
                    }
                    child = child.next;
                }
                return object;
            }
        }
        return JsonNull.INSTANCE;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    public static byte[] print(JsonObject value) throws IOException {
        byte[] var4;
        RecoveredJsonRuntime.Context context = new RecoveredJsonJvmServices().context();
        RecoveredJsonRuntime.Node root = RecoveredJsonRuntime.createObject_4f590(context);
        if (root == null) {
            throw new ConfigurationFiles.Failure(5000);
        }
        try {
            ConfigurationJson.fill(root, (JsonElement)value, context);
            byte[] text = RecoveredJsonRuntime.printCompact_4dbe0(root, context);
            if (text == null) {
                throw new ConfigurationFiles.Failure(5000);
            }
            var4 = text;
        }
        finally {
            RecoveredJsonRuntime.deleteTree_4d240(root, context);
        }
        return var4;
    }

    private static void fill(RecoveredJsonRuntime.Node node, JsonElement value, RecoveredJsonRuntime.Context context) throws IOException {
        block3: {
            block2: {
                if (!value.isJsonObject()) break block2;
                for (Map.Entry member : value.getAsJsonObject().entrySet()) {
                    ConfigurationJson.add(node, RecoveredJsonRuntime.cString((String)member.getKey()), (JsonElement)member.getValue(), context);
                }
                break block3;
            }
            if (!value.isJsonArray()) break block3;
            for (JsonElement child : value.getAsJsonArray()) {
                ConfigurationJson.add(node, null, child, context);
            }
        }
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    private static void add(RecoveredJsonRuntime.Node parent, byte[] name, JsonElement value, RecoveredJsonRuntime.Context context) throws IOException {
        RecoveredJsonRuntime.Node holder;
        RecoveredJsonRuntime.Node node = holder = name == null ? RecoveredJsonRuntime.createObject_4f590(context) : parent;
        byte[] key = name == null ? new byte[]{0} : name;
        if (holder == null) {
            throw new ConfigurationFiles.Failure(5000);
        }
        RecoveredJsonRuntime.Node child = null;
        try {
            if (value.isJsonObject()) {
                child = RecoveredJsonRuntime.writeObject_4f480(holder, key, context);
            } else if (value.isJsonArray()) {
                child = RecoveredJsonRuntime.writeArray_4f5d0(holder, key, context);
            } else if (value.isJsonPrimitive()) {
                JsonPrimitive primitive = value.getAsJsonPrimitive();
                child = primitive.isBoolean() ? RecoveredJsonRuntime.writeBoolean_4ed40(holder, key, primitive.getAsBoolean() ? 1 : 0, context) : (primitive.isNumber() ? RecoveredJsonRuntime.writeNumber_4eeb0(holder, key, primitive.getAsDouble(), context) : RecoveredJsonRuntime.writeString_4f080(holder, key, RecoveredJsonRuntime.cString(primitive.getAsString()), context));
            } else {
                child = RecoveredJsonRuntime.createObject_4f590(context);
                if (child != null) {
                    child.type = 4;
                    if (RecoveredJsonRuntime.attachName_4e5b0(holder, key, child, context) == 0) {
                        RecoveredJsonRuntime.deleteTree_4d240(child, context);
                        child = null;
                    }
                }
            }
            if (child == null) {
                throw new ConfigurationFiles.Failure(5000);
            }
            if (name == null) {
                holder.child = null;
                context.allocator.release(child.name);
                child.name = null;
                child.previous = null;
                child.next = null;
                if (RecoveredJsonRuntime.append_4e560(parent, child) == 0) {
                    RecoveredJsonRuntime.deleteTree_4d240(child, context);
                    throw new ConfigurationFiles.Failure(5000);
                }
            }
            ConfigurationJson.fill(child, value, context);
        }
        finally {
            if (name == null) {
                RecoveredJsonRuntime.deleteTree_4d240(holder, context);
            }
        }
    }
}

