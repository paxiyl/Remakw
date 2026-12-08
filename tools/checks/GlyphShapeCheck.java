package dev.slinky.client.render;

import java.awt.image.BufferedImage;
import java.util.*;

/** Bitmap font outlines: merged runs cover exactly the same pixels as one square per pixel, and big font sheets fit the budget. */
public class GlyphShapeCheck {
    static byte[] render(List<FontRasterization.Vertex> shape, int limit) {
        byte[] out = new byte[40 * 40];
        FontRasterization.rasterize(out, 0, 40, 40, 40, 0.35f, shape, 2f, 2f, 0f, 0f, 0, -34, true,
                new FontRasterization.Scratch(() -> { throw new IllegalStateException("budget"); }, limit));
        return out;
    }
    static List<FontRasterization.Vertex> perPixel(BufferedImage sheet, int slot, int cell) { // the old construction
        List<FontRasterization.Vertex> r = new ArrayList<>(); int left = (slot & 15) * cell, top = (slot >>> 4) * cell;
        for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) if (sheet.getRGB(left + x, top + y) >>> 24 != 0) {
            int x0 = x * 2, x1 = x0 + 2, y1 = 16 - y * 2, y0 = y1 - 2;
            r.add(new FontRasterization.Vertex(1, x0, y0, 0, 0, 0, 0)); r.add(new FontRasterization.Vertex(2, x1, y0, 0, 0, 0, 0));
            r.add(new FontRasterization.Vertex(2, x1, y1, 0, 0, 0, 0)); r.add(new FontRasterization.Vertex(2, x0, y1, 0, 0, 0, 0)); r.add(new FontRasterization.Vertex(2, x0, y0, 0, 0, 0, 0)); }
        return r;
    }
    public static void main(String[] a) {
        Random rnd = new Random(2); int bad = 0;
        for (int round = 0; round < 40; round++) {
            BufferedImage small = new BufferedImage(128, 128, BufferedImage.TYPE_INT_ARGB);
            int slot = 33 + rnd.nextInt(90); int left = (slot & 15) * 8, top = (slot >>> 4) * 8;
            for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) if (rnd.nextInt(100) < 45) small.setRGB(left + x, top + y, 0xFFFFFFFF);
            byte[] ref = render(perPixel(small, slot, 8), FontRasterization.Scratch.TRUETYPE_LIMIT);
            byte[] merged = render(GameFontProvider.bitmapShape(small, slot, true, 0, false), FontRasterization.Scratch.TRUETYPE_LIMIT);
            if (!Arrays.equals(ref, merged)) { bad++; System.out.println("merged runs differ from per-pixel squares, slot " + slot); }
            // the same glyph on a 64 px per cell sheet (scale 8)
            BufferedImage hd = new BufferedImage(1024, 1024, BufferedImage.TYPE_INT_ARGB);
            for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) if (small.getRGB(left + x, top + y) >>> 24 != 0)
                for (int dy = 0; dy < 8; dy++) for (int dx = 0; dx < 8; dx++) hd.setRGB((slot & 15) * 64 + x * 8 + dx, (slot >>> 4) * 64 + y * 8 + dy, 0xFFFFFFFF);
            List<FontRasterization.Vertex> big = GameFontProvider.bitmapShape(hd, slot, true, 0, false);
            if (!Arrays.equals(ref, render(big, FontRasterization.Scratch.TRUETYPE_LIMIT))) { bad++; System.out.println("HD sheet does not give the vanilla outline, slot " + slot); }
        }
        // a worst case: every pixel set on a 64 px sheet used to need one contour per HD pixel
        BufferedImage solid = new BufferedImage(1024, 1024, BufferedImage.TYPE_INT_ARGB);
        for (int y = 0; y < 64; y++) for (int x = 0; x < 64; x++) solid.setRGB(x, y, 0xFFFFFFFF);
        try { render(GameFontProvider.bitmapShape(solid, 0, true, 0, false), FontRasterization.Scratch.TRUETYPE_LIMIT); System.out.println("solid HD glyph fits the old budget"); } catch (IllegalStateException e) { bad++; System.out.println("solid HD glyph exceeds the old budget"); }
        System.out.println("bad=" + bad);
    }
}
