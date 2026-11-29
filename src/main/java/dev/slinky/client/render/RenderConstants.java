package dev.slinky.client.render;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.slinky.inject.Platform;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.Reader;
import java.io.UnsupportedEncodingException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public final class RenderConstants {
    private static final Map<Integer, byte[]> SPANS = new LinkedHashMap<Integer, byte[]>();
    private static final long CAPTURE_BASE = RenderConstants.captureBase();
    private static final ConcurrentHashMap<Integer, String> TEXTS;

    /*
     * Enabled aggressive block sorting
     * Enabled unnecessary exception pruning
     * Enabled aggressive exception aggregation
     */
    private static long captureBase() {
        try (InputStreamReader r = new InputStreamReader(Platform.resource("/assets/slinkysemantic/MetadataCatalog.json"), "UTF-8");){
            long l = Long.decode(new JsonParser().parse((Reader)r).getAsJsonObject().get("runtime_base").getAsString());
            return l;
        }
        catch (IOException var15) {
            throw new ExceptionInInitializerError(var15);
        }
    }

    private RenderConstants() {
    }

    private static ByteBuffer at(int address, int count) {
        for (Map.Entry<Integer, byte[]> row : SPANS.entrySet()) {
            int offset = address - row.getKey();
            if (offset < 0 || offset + count > row.getValue().length) continue;
            return ByteBuffer.wrap(row.getValue(), offset, count).order(ByteOrder.LITTLE_ENDIAN);
        }
        throw new IllegalArgumentException("Uncaptured immutable drawing operand 0x" + Integer.toHexString(address));
    }

    public static int i(int address) {
        return RenderConstants.at(address, 4).getInt();
    }

    public static long l(int address) {
        return RenderConstants.at(address, 8).getLong();
    }

    public static float f(int address) {
        return RenderConstants.at(address, 4).getFloat();
    }

    public static double d(int address) {
        return RenderConstants.at(address, 8).getDouble();
    }

    public static int u16(int address) {
        return RenderConstants.at(address, 2).getShort() & 0xFFFF;
    }

    public static String text(int address) {
        String cached = TEXTS.get(address);
        if (cached == null) {
            cached = RenderConstants.decode(address);
            TEXTS.put(address, cached);
        }
        return cached;
    }

    private static String decode(int address) {
        int b;
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        for (int n = 0; n < 256 && (b = RenderConstants.at(address + n, 1).get() & 0xFF) != 0; ++n) {
            bytes.write(b);
        }
        try {
            return new String(bytes.toByteArray(), "UTF-8");
        }
        catch (UnsupportedEncodingException var4) {
            throw new AssertionError((Object)var4);
        }
    }

    public static String pointerText(int address) {
        long p = RenderConstants.l(address);
        return p == 0L ? null : RenderConstants.text((int)(p - CAPTURE_BASE));
    }

    static {
        try (InputStreamReader r = new InputStreamReader(Platform.resource("/assets/slinkysemantic/RenderConstants.json"), "UTF-8");){
            for (JsonElement e : new JsonParser().parse((Reader)r).getAsJsonArray()) {
                JsonObject row = e.getAsJsonObject();
                String hex = row.get("bytes").getAsString();
                byte[] bytes = new byte[hex.length() / 2];
                for (int i = 0; i < bytes.length; ++i) {
                    bytes[i] = (byte)Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
                }
                SPANS.put(row.get("address").getAsInt(), bytes);
            }
        }
        catch (IOException var18) {
            throw new ExceptionInInitializerError(var18);
        }
        TEXTS = new ConcurrentHashMap();
    }
}

