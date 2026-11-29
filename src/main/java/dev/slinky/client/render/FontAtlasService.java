package dev.slinky.client.render;

import dev.slinky.client.render.FontGlyphCache;
import dev.slinky.client.render.FontServices;
import dev.slinky.client.render.RenderConstants;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;

public strictfp final class FontAtlasService {
    public static boolean allocate(Canvas canvas) {
        int index;
        Stash stash = canvas.stash;
        FontGlyphCache.Stash cache = stash.cache;
        if (stash.dirty()) {
            int x = cache.dirtyX;
            int y = cache.dirtyY;
            int width = cache.dirtyRight - x;
            int height = cache.dirtyBottom - y;
            stash.clean();
            int texture = canvas.textures[canvas.index];
            if (texture != 0) {
                canvas.driver.upload(texture, x, y, width, height, cache.pixels);
            }
        }
        if ((index = canvas.index) > 2) {
            return false;
        }
        int[] dimensions = new int[]{canvas.queryWidth, canvas.queryHeight};
        int texture = canvas.textures[index + 1];
        if (texture != 0) {
            canvas.driver.dimensions(texture, dimensions);
        } else {
            int created;
            canvas.driver.dimensions(canvas.textures[index], dimensions);
            if (dimensions[0] > dimensions[1]) {
                dimensions[1] = dimensions[1] + dimensions[1];
            } else {
                dimensions[0] = dimensions[0] + dimensions[0];
            }
            if (dimensions[0] >= 2049 || dimensions[1] >= 2049) {
                dimensions[1] = 2048;
                dimensions[0] = 2048;
            }
            canvas.textures[canvas.index + 1] = created = canvas.driver.create(1, dimensions[0], dimensions[1], 0, null);
        }
        ++canvas.index;
        FontAtlasService.reset(canvas.stash, dimensions[0], dimensions[1], canvas.resetX, canvas.resetY);
        return true;
    }

    public static boolean reset(Stash stash, int width, int height, int incomingX, int incomingY) {
        if (stash == null) {
            return false;
        }
        FontGlyphCache.Stash cache = stash.cache;
        if (stash.dirty()) {
            if (stash.upload != null) {
                stash.upload.upload(new int[]{cache.dirtyX, cache.dirtyY, cache.dirtyRight, cache.dirtyBottom}, cache.pixels);
            }
            stash.clean();
        }
        if (stash.vertexCount > 0) {
            if (stash.flush != null) {
                stash.flush.flush(stash.positions, stash.uv, stash.colors, stash.vertexCount);
            }
            stash.vertexCount = 0;
        }
        if (stash.resized != null && !stash.resized.resize(width, height)) {
            return false;
        }
        cache.atlas = new FontServices.Atlas(width, height);
        long size = height * width;
        cache.pixels = stash.allocation.resize(cache.pixels, size);
        if (cache.pixels == null) {
            return false;
        }
        Arrays.fill(cache.pixels, 0, (int)size, (byte)0);
        cache.dirtyX = width;
        cache.dirtyY = height;
        cache.dirtyBottom = 0;
        cache.dirtyRight = 0;
        for (FontGlyphCache.Font font : stash.fonts) {
            font.glyphs.clear();
            Arrays.fill(font.heads, -1);
        }
        stash.width = width;
        stash.height = height;
        cache.stride = width;
        stash.inverseWidth = RenderConstants.f(2838368) / (float)width;
        stash.inverseHeight = RenderConstants.f(2838372) / (float)height;
        int[] point = cache.atlas.add(2, 2);
        if (point != null) {
            int x = point[0];
            int y = point[1];
            int offset = width * y + x;
            cache.pixels[offset + width + 1] = -1;
            cache.pixels[offset + width] = -1;
            cache.pixels[offset + 1] = -1;
            cache.pixels[offset] = -1;
            cache.dirtyX = Math.min(cache.dirtyX, x);
            cache.dirtyY = Math.min(cache.dirtyY, y);
            cache.dirtyRight = Math.max(cache.dirtyRight, x + 2);
            cache.dirtyBottom = Math.max(cache.dirtyBottom, y + 2);
        }
        return true;
    }

    private FontAtlasService() {
    }

    public static interface VertexFlush {
        public void flush(float[] var1, float[] var2, int[] var3, int var4);
    }

    public strictfp static final class Stash {
        public final FontGlyphCache.Stash cache;
        public int width;
        public int height;
        public int vertexCount;
        public float inverseWidth;
        public float inverseHeight;
        public float[] positions;
        public float[] uv;
        public int[] colors;
        public final List<FontGlyphCache.Font> fonts;
        public DirtyUpload upload;
        public VertexFlush flush;
        public ResizeNotification resized;
        public Allocation allocation;

        public Stash(FontGlyphCache.Stash cache, int width, int height, List<FontGlyphCache.Font> fonts, Allocation allocation) {
            this.cache = Objects.requireNonNull(cache);
            this.width = width;
            this.height = height;
            this.fonts = Objects.requireNonNull(fonts);
            this.allocation = Objects.requireNonNull(allocation);
        }

        public boolean dirty() {
            return this.cache.dirtyX < this.cache.dirtyRight && this.cache.dirtyY < this.cache.dirtyBottom;
        }

        public void clean() {
            this.cache.dirtyX = this.width;
            this.cache.dirtyY = this.height;
            this.cache.dirtyBottom = 0;
            this.cache.dirtyRight = 0;
        }
    }

    public static interface ResizeNotification {
        public boolean resize(int var1, int var2);
    }

    public static interface Driver {
        public void upload(int var1, int var2, int var3, int var4, int var5, byte[] var6);

        public void dimensions(int var1, int[] var2);

        public int create(int var1, int var2, int var3, int var4, byte[] var5);
    }

    public static interface DirtyUpload {
        public void upload(int[] var1, byte[] var2);
    }

    public strictfp static final class Canvas {
        public Stash stash;
        public int index;
        public final int[] textures;
        public final Driver driver;
        public final int queryWidth;
        public final int queryHeight;
        public final int resetX;
        public final int resetY;

        public Canvas(Stash stash, int index, int[] textures, Driver driver, int queryWidth, int queryHeight, int resetX, int resetY) {
            this.stash = stash;
            this.index = index;
            this.textures = Objects.requireNonNull(textures);
            this.driver = Objects.requireNonNull(driver);
            this.queryWidth = queryWidth;
            this.queryHeight = queryHeight;
            this.resetX = resetX;
            this.resetY = resetY;
        }
    }

    public static interface Allocation {
        public byte[] resize(byte[] var1, long var2);
    }
}

