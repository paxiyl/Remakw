package dev.slinky.client.render;

import dev.slinky.client.render.CanvasFonts;
import dev.slinky.client.render.FontGlyphCache;
import dev.slinky.client.render.FontRasterization;
import dev.slinky.client.render.FontTables;
import dev.slinky.inject.Platform;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;

public final class BundledGuiFonts {
    public static CanvasFonts.Engine load(int style) {
        byte[] bytes;
        String name = style == 1 ? "InterSemiBold.ttf" : "Inter-Medium.ttf";
        try (InputStream input = Platform.resource("/assets/slinkysemantic/fonts/" + name);){
            int count;
            if (input == null) {
                throw new IOException("Missing bundled GUI font " + name);
            }
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            while ((count = input.read(buffer)) != -1) {
                output.write(buffer, 0, count);
            }
            bytes = output.toByteArray();
        }
        catch (IOException var19) {
            throw new IllegalStateException("Cannot load GUI font", var19);
        }
        FontTables.Font font = new FontTables.Font(bytes, new FontRasterization.Scratch(() -> {
            throw new IllegalStateException("GUI glyph scratch capacity exceeded");
        }));
        font.head = BundledGuiFonts.table(bytes, "head");
        font.hhea = BundledGuiFonts.table(bytes, "hhea");
        font.hmtx = BundledGuiFonts.table(bytes, "hmtx");
        font.loca = BundledGuiFonts.table(bytes, "loca");
        font.glyf = BundledGuiFonts.table(bytes, "glyf");
        font.kern = BundledGuiFonts.table(bytes, "kern");
        font.gpos = BundledGuiFonts.table(bytes, "GPOS");
        font.glyphCount = FontTables.u16(bytes, BundledGuiFonts.required(BundledGuiFonts.table(bytes, "maxp")) + 4);
        font.locaFormat = FontTables.u16(bytes, BundledGuiFonts.required(font.head) + 50);
        int map = BundledGuiFonts.required(BundledGuiFonts.table(bytes, "cmap"));
        for (int i = 0; i < FontTables.u16(bytes, map + 2); ++i) {
            int record = map + 4 + i * 8;
            int candidate = map + FontTables.u32(bytes, record + 4);
            int format = FontTables.u16(bytes, candidate);
            int platform = FontTables.u16(bytes, record);
            int encoding = FontTables.u16(bytes, record + 2);
            if (platform != 0 && (platform != 3 || encoding != 1 && encoding != 10) || format != 4 && format != 12 || font.cmap != 0 && format != 12) continue;
            font.cmap = candidate;
        }
        BundledGuiFonts.required(font.cmap);
        BundledGuiFonts.required(font.glyf);
        BundledGuiFonts.required(font.loca);
        BundledGuiFonts.required(font.hhea);
        BundledGuiFonts.required(font.hmtx);
        float units = FontTables.s16(bytes, font.hhea + 4) - FontTables.s16(bytes, font.hhea + 6);
        float ascent = (float)FontTables.s16(bytes, font.hhea + 4) / units;
        float descent = (float)FontTables.s16(bytes, font.hhea + 6) / units;
        float gap = (float)FontTables.s16(bytes, font.hhea + 8) / units;
        int[] buckets = new int[256];
        Arrays.fill(buckets, -1);
        return new CanvasFonts.Engine(new FontGlyphCache.Font(font, buckets, ascent, descent, ascent - descent + gap), null, 512, 256);
    }

    private static int required(int offset) {
        if (offset == 0) {
            throw new IllegalStateException("Incomplete bundled TrueType face");
        }
        return offset;
    }

    private static int table(byte[] bytes, String tag) {
        int count = FontTables.u16(bytes, 4);
        for (int i = 0; i < count; ++i) {
            int record = 12 + i * 16;
            boolean match = true;
            for (int n = 0; n < 4; ++n) {
                match &= bytes[record + n] == tag.charAt(n);
            }
            if (!match) continue;
            return FontTables.u32(bytes, record + 8);
        }
        return 0;
    }

    private BundledGuiFonts() {
    }
}

