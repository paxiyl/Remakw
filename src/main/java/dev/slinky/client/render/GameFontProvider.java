package dev.slinky.client.render;

import dev.slinky.client.render.FontGlyphCache;
import dev.slinky.client.render.FontRasterization;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import javax.imageio.ImageIO;
import net.minecraft.client.Minecraft;
import net.minecraft.client.resources.IResourceManager;
import net.minecraft.util.ResourceLocation;

public final class GameFontProvider
implements FontGlyphCache.Source {
    private final Minecraft game;
    private final boolean bold;
    private final boolean unicode;
    private final IResourceManager resources;
    private final BufferedImage ascii;
    private final byte[] sizes = new byte[65536];
    private final Map<Integer, BufferedImage> pages = new HashMap<Integer, BufferedImage>();
    private final Map<Integer, List<FontRasterization.Vertex>> outlines = new HashMap<Integer, List<FontRasterization.Vertex>>();
    /** Large on purpose: a 256 px glyph sheet from a resource pack costs far more than the recovered 96 kB stack budget. */
    private static final int SCRATCH_LIMIT = 64 * 1024 * 1024;
    private final FontRasterization.Scratch scratch = new FontRasterization.Scratch(() -> {
        throw new IllegalStateException("Game glyph scratch budget exceeded");
    }, SCRATCH_LIMIT);

    public GameFontProvider(Minecraft game) throws IOException {
        this(game, false);
    }

    public GameFontProvider(Minecraft game, boolean bold) throws IOException {
        this.game = game;
        this.bold = bold;
        this.unicode = game.field_71466_p.func_82883_a();
        this.resources = game.func_110442_L();
        this.ascii = this.image("textures/font/ascii.png");
        try (InputStream input = this.resources.func_110536_a(new ResourceLocation("font/glyph_sizes.bin")).func_110527_b();){
            int read;
            for (int offset = 0; offset < this.sizes.length; offset += read) {
                read = input.read(this.sizes, offset, this.sizes.length - offset);
                if (read >= 0) continue;
                throw new IOException("Incomplete game glyph-size resource");
            }
        }
    }

    private BufferedImage image(String path) throws IOException {
        BufferedImage var5;
        try (InputStream input = this.resources.func_110536_a(new ResourceLocation(path)).func_110527_b();){
            BufferedImage result = ImageIO.read(input);
            if (result == null) {
                throw new IOException("Unreadable game font bitmap " + path);
            }
            var5 = result;
        }
        return var5;
    }

    @Override
    public int unitsPerEm() {
        return 18;
    }

    boolean isCurrent() {
        return this.unicode == this.game.field_71466_p.func_82883_a();
    }

    @Override
    public int map(int codepoint) {
        return codepoint >= 0 && codepoint <= 65535 ? codepoint : 0;
    }

    @Override
    public int advance(int glyph) {
        return (Math.max(0, this.game.field_71466_p.func_78263_a((char)glyph)) + (this.bold && glyph != 167 ? 1 : 0)) * 2;
    }

    @Override
    public int kern(int previous, int current) {
        return 0;
    }

    @Override
    public FontRasterization.Scratch scratch() {
        return this.scratch;
    }

    @Override
    public int[] box(int glyph) {
        List<FontRasterization.Vertex> vertices = this.shape(glyph);
        if (vertices.isEmpty()) {
            return null;
        }
        int minX = Integer.MAX_VALUE;
        int minY = Integer.MAX_VALUE;
        int maxX = Integer.MIN_VALUE;
        int maxY = Integer.MIN_VALUE;
        for (FontRasterization.Vertex vertex : vertices) {
            minX = Math.min(minX, vertex.x);
            minY = Math.min(minY, vertex.y);
            maxX = Math.max(maxX, vertex.x);
            maxY = Math.max(maxY, vertex.y);
        }
        return new int[]{minX, minY, maxX, maxY};
    }

    /**
     * Outline of one bitmap glyph: every horizontal run of set pixels becomes one rectangle. Sheets of any resolution
     * work: the glyph is sampled on the vanilla grid (8x8 for the ASCII sheet, 16x16 for unicode pages), a cell of the
     * grid is set when any pixel of the matching block of the sheet is visible, so a 128 px font pack gives the same
     * outline as the vanilla sheet instead of 256 times as many contours.
     */
    static List<FontRasterization.Vertex> bitmapShape(BufferedImage bitmap, int slot, boolean basic, int sizeByte, boolean bold) {
        ArrayList<FontRasterization.Vertex> result = new ArrayList<FontRasterization.Vertex>();
        int designWidth = basic ? 8 : 16;
        int designHeight = designWidth;
        int cellWidth = bitmap.getWidth() / 16;
        int cellHeight = bitmap.getHeight() / 16;
        int left = (slot & 0xF) * cellWidth;
        int top = (slot >>> 4) * cellHeight;
        int start = basic ? 0 : sizeByte >>> 4;
        int units = basic ? 2 : 1;
        int end = basic ? designWidth : Math.min(designWidth, (sizeByte & 0xF) + 1);
        for (int y = 0; y < designHeight; ++y) {
            int runStart = -1;
            for (int x = start; x <= end; ++x) {
                boolean set = x < end && GameFontProvider.visible(bitmap, left, top, cellWidth, cellHeight, designWidth, designHeight, x, y);
                if (set && runStart < 0) {
                    runStart = x;
                } else if (!set && runStart >= 0) {
                    int x0 = (runStart - start) * units;
                    int x1 = (x - start) * units + (bold ? 2 : 0);
                    int y1 = 16 - y * units;
                    int y0 = y1 - units;
                    result.add(new FontRasterization.Vertex(1, x0, y0, 0, 0, 0, 0));
                    result.add(new FontRasterization.Vertex(2, x1, y0, 0, 0, 0, 0));
                    result.add(new FontRasterization.Vertex(2, x1, y1, 0, 0, 0, 0));
                    result.add(new FontRasterization.Vertex(2, x0, y1, 0, 0, 0, 0));
                    result.add(new FontRasterization.Vertex(2, x0, y0, 0, 0, 0, 0));
                    runStart = -1;
                }
            }
        }
        return result;
    }

    private static boolean visible(BufferedImage bitmap, int left, int top, int cellWidth, int cellHeight, int designWidth, int designHeight, int x, int y) {
        int px0 = x * cellWidth / designWidth;
        int px1 = Math.max(px0 + 1, (x + 1) * cellWidth / designWidth);
        int py0 = y * cellHeight / designHeight;
        int py1 = Math.max(py0 + 1, (y + 1) * cellHeight / designHeight);
        for (int py = py0; py < py1 && py < cellHeight; ++py) {
            for (int px = px0; px < px1 && px < cellWidth; ++px) {
                if (bitmap.getRGB(left + px, top + py) >>> 24 != 0) {
                    return true;
                }
            }
        }
        return false;
    }

    @Override
    public List<FontRasterization.Vertex> shape(int glyph) {
        List<FontRasterization.Vertex> existing = this.outlines.get(glyph);
        if (existing != null) {
            return existing;
        }
        ArrayList<FontRasterization.Vertex> result = new ArrayList<FontRasterization.Vertex>();
        if (glyph != 32 && glyph != 167) {
            BufferedImage bitmap;
            boolean basic = glyph >= 33 && glyph <= 126 && !this.unicode;
            try {
                if (basic) {
                    bitmap = this.ascii;
                } else {
                    int page = glyph >>> 8;
                    bitmap = this.pages.get(page);
                    if (bitmap == null && this.sizes[glyph] != 0) {
                        bitmap = this.image(String.format(Locale.ROOT, "textures/font/unicode_page_%02x.png", page));
                        this.pages.put(page, bitmap);
                    }
                    if (bitmap == null) {
                        this.outlines.put(glyph, result);
                        return result;
                    }
                }
            }
            catch (IOException var20) {
                throw new IllegalStateException("Game font resource failed", var20);
            }
            result.addAll(GameFontProvider.bitmapShape(bitmap, glyph & 0xFF, basic, this.sizes[glyph] & 0xFF, this.bold));
            this.outlines.put(glyph, result);
            return result;
        }
        this.outlines.put(glyph, result);
        return result;
    }
}

