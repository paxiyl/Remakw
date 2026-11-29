package dev.slinky.client.render;

import dev.slinky.client.hook.GlStateScope;
import dev.slinky.client.hook.RenderHooks;
import dev.slinky.client.render.BundledGuiFonts;
import dev.slinky.client.render.FontAtlasService;
import dev.slinky.client.render.FontGlyphCache;
import dev.slinky.client.render.FontServices;
import dev.slinky.client.render.GameFontProvider;
import dev.slinky.client.render.RenderConstants;
import java.io.IOException;
import java.nio.Buffer;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.GlStateManager;
import net.minecraft.client.resources.IReloadableResourceManager;
import org.lwjgl.BufferUtils;
import org.lwjgl.LWJGLException;
import org.lwjgl.opengl.Display;
import org.lwjgl.opengl.GL11;

public strictfp final class CanvasFonts {
    private static final float[] IDENTITY = new float[]{1.0f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f};
    private static Engine engine;
    private static Engine secondary;
    private static boolean listener;
    private static final Map<Integer, Integer> textures;
    private static boolean guiFace;
    private static Engine guiEngine;
    private static Engine guiSecondary;
    private static final Map<Integer, Integer> uploadedVersions;

    static int allocateTextureIdentity() {
        return Engine.textureSequence++;
    }

    private static Engine current() {
        return CanvasFonts.current(0);
    }

    public static GuiFaceScope guiFace() {
        return new GuiFaceScope();
    }

    private static Engine current(int style) {
        Engine selected;
        if (guiFace) {
            Engine selected2;
            Engine engine = selected2 = style == 1 ? guiSecondary : guiEngine;
            if (selected2 == null) {
                selected2 = BundledGuiFonts.load(style);
                if (style == 1) {
                    guiSecondary = selected2;
                } else {
                    guiEngine = selected2;
                }
            }
            return selected2;
        }
        Engine engine = selected = style == 1 ? secondary : CanvasFonts.engine;
        if (selected != null && selected.resourceSource != null && !selected.resourceSource.isCurrent()) {
            CanvasFonts.release();
            selected = null;
        }
        if (selected == null) {
            Minecraft game = Minecraft.func_71410_x();
            if (!listener && game.func_110442_L() instanceof IReloadableResourceManager) {
                listener = true;
                ((IReloadableResourceManager)game.func_110442_L()).func_110542_a(resources -> CanvasFonts.release());
            }
            try {
                GameFontProvider source = new GameFontProvider(game, style == 1);
                int[] heads = new int[256];
                Arrays.fill(heads, -1);
                FontGlyphCache.Font font = new FontGlyphCache.Font(null, heads, 0.8888889f, -0.11111111f, 1.0f);
                selected = new Engine(font, source, 512, 256);
                if (style == 1) {
                    secondary = selected;
                } else {
                    CanvasFonts.engine = selected;
                }
            }
            catch (IOException var6) {
                throw new IllegalStateException("Cannot load game font resources", var6);
            }
        }
        return selected;
    }

    public static Engine bindEngine(Engine next) {
        Engine previous = engine;
        engine = Objects.requireNonNull(next);
        secondary = next;
        return previous;
    }

    public static void restoreEngine(Engine previous) {
        engine = previous;
        secondary = null;
    }

    public static void bindGuiEngine(Engine next) {
        guiSecondary = next;
        guiEngine = next;
    }

    public static float bounds(String text, float x, float y, float size, int alignment, float[] output) {
        return CanvasFonts.current().bounds(text, x, y, size, alignment, output);
    }

    public static Text text(String text, float x, float y, float size, int alignment, float[] transform) {
        return CanvasFonts.current().text(text, x, y, size, alignment, transform);
    }

    public static Text text(String text, float x, float y, float size, int alignment, float[] transform, int style) {
        return CanvasFonts.current(style).text(text, x, y, size, alignment, transform);
    }

    public static float width(String text, int style, float size) {
        return CanvasFonts.current(style).bounds(text, 0.0f, 0.0f, size, 9, null);
    }

    public static void render(Text text, int color, float alpha) {
        if (GlStateScope.active()) {
            CanvasFonts.draw(text, color, alpha);
        } else {
            try (GlStateScope attributes = GlStateScope.open();){
                CanvasFonts.draw(text, color, alpha);
            }
        }
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    private static void draw(Text text, int color, float alpha) {
        GlStateManager.func_179098_w();
        GlStateManager.func_179118_c();
        GL11.glShadeModel((int)7425);
        GL11.glTexEnvi((int)8960, (int)8704, (int)8448);
        GlStateManager.func_179131_c((float)((float)(color >>> 16 & 0xFF) / 255.0f), (float)((float)(color >>> 8 & 0xFF) / 255.0f), (float)((float)(color & 0xFF) / 255.0f), (float)((float)(color >>> 24) / 255.0f * alpha));
        for (Batch batch : text.batches) {
            Integer texture = textures.get(batch.texture);
            if (texture == null) {
                texture = GL11.glGenTextures();
                textures.put(batch.texture, texture);
            }
            GlStateManager.func_179144_i((int)texture);
            Integer uploaded = uploadedVersions.get(batch.texture);
            if (uploaded == null || uploaded != batch.version[0]) {
                GL11.glTexParameteri((int)3553, (int)10241, (int)9729);
                GL11.glTexParameteri((int)3553, (int)10240, (int)9729);
                GL11.glTexParameteri((int)3553, (int)10242, (int)10496);
                GL11.glTexParameteri((int)3553, (int)10243, (int)10496);
                ByteBuffer pixels = BufferUtils.createByteBuffer((int)batch.pixels.length);
                ((Buffer)pixels.put(batch.pixels)).flip();
                GL11.glPixelStorei((int)3317, (int)1);
                GL11.glTexImage2D((int)3553, (int)0, (int)6406, (int)batch.width, (int)batch.height, (int)0, (int)6406, (int)5121, (ByteBuffer)pixels);
                uploadedVersions.put(batch.texture, batch.version[0]);
            }
            GL11.glBegin((int)4);
            try {
                for (float[] vertex : batch.vertices) {
                    GL11.glTexCoord2f((float)vertex[2], (float)vertex[3]);
                    GL11.glVertex2f((float)vertex[0], (float)vertex[1]);
                }
            }
            finally {
                GL11.glEnd();
            }
        }
        GlStateManager.func_179090_x();
    }

    /*
     * Enabled force condition propagation
     * Lifted jumps to return sites
     */
    public static void release() {
        if (!textures.isEmpty() && Display.isCreated()) {
            try {
                if (!Display.isCurrent()) return;
                for (int texture : textures.values()) {
                    GlStateManager.func_179150_h((int)texture);
                }
                return;
            }
            catch (LWJGLException var5) {
                throw new IllegalStateException("Cannot release font textures", var5);
            }
            finally {
                textures.clear();
                uploadedVersions.clear();
                guiSecondary = null;
                guiEngine = null;
                secondary = null;
                engine = null;
            }
        } else {
            textures.clear();
            uploadedVersions.clear();
            guiSecondary = null;
            guiEngine = null;
            secondary = null;
            engine = null;
        }
    }

    private CanvasFonts() {
    }

    static /* synthetic */ boolean access$800() {
        return guiFace;
    }

    static {
        textures = new HashMap<Integer, Integer>();
        uploadedVersions = new HashMap<Integer, Integer>();
    }

    public strictfp static final class Text {
        public final String text;
        public final List<Batch> batches;
        public final float end;

        Text(String text, List<Batch> batches, float end) {
            this.text = text;
            this.batches = batches;
            this.end = end;
        }
    }

    public strictfp static final class GuiFaceScope
    implements AutoCloseable {
        private final boolean previous = CanvasFonts.access$800();

        private GuiFaceScope() {
            guiFace = true;
        }

        @Override
        public void close() {
            guiFace = this.previous;
        }
    }

    public strictfp static final class Engine {
        private final FontGlyphCache face;
        private final FontAtlasService.Canvas atlas;
        private final GameFontProvider resourceSource;
        private final Map<Integer, int[]> dimensions = new HashMap<Integer, int[]>();
        private final Map<Integer, byte[]> images = new HashMap<Integer, byte[]>();
        private final Map<Integer, int[]> versions = new HashMap<Integer, int[]>();
        private static int textureSequence = 1;

        public Engine(FontGlyphCache.Font font, FontGlyphCache.Source source, int width, int height) {
            this.resourceSource = source instanceof GameFontProvider ? (GameFontProvider)source : null;
            FontGlyphCache.Stash cache = new FontGlyphCache.Stash(new FontServices.Atlas(width, height), new byte[width * height], width, width, height, 0, 0, null);
            FontAtlasService.Stash stash = new FontAtlasService.Stash(cache, width, height, Arrays.asList(font), (previous, count) -> new byte[(int)count]);
            FontAtlasService.Driver driver = new FontAtlasService.Driver(){

                @Override
                public void upload(int texture, int x, int y, int w, int h, byte[] pixels) {
                    int stride = ((int[])dimensions.get(texture))[0];
                    byte[] target = (byte[])images.get(texture);
                    for (int row = 0; row < h; ++row) {
                        System.arraycopy(pixels, (y + row) * stride + x, target, (y + row) * stride + x, w);
                    }
                    int[] nArray = (int[])versions.get(texture);
                    nArray[0] = nArray[0] + 1;
                }

                @Override
                public void dimensions(int texture, int[] output) {
                    int[] found = (int[])dimensions.get(texture);
                    if (found == null) {
                        throw new IllegalStateException("Unknown caller atlas");
                    }
                    output[0] = found[0];
                    output[1] = found[1];
                }

                @Override
                public int create(int type, int w, int h, int flags, byte[] pixels) {
                    int id = textureSequence++;
                    dimensions.put(id, new int[]{w, h});
                    images.put(id, pixels == null ? new byte[w * h] : (byte[])pixels.clone());
                    versions.put(id, new int[1]);
                    return id;
                }
            };
            int texture = driver.create(1, width, height, 0, null);
            this.atlas = new FontAtlasService.Canvas(stash, 0, new int[]{texture, 0, 0, 0}, driver, width, height, 0, 0);
            FontAtlasService.reset(stash, width, height, 0, 0);
            this.face = new FontGlyphCache(cache, font, source);
        }

        public float bounds(String text, float x, float y, float size, int alignment, float[] output) {
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            return FontServices.canvasBounds(this.face, 0, x, y, bytes, bytes.length, size, 0.0f, 0.0f, alignment, true, this.atlas.stash.inverseWidth, this.atlas.stash.inverseHeight, IDENTITY, (float)RenderHooks.canvasScale(), output);
        }

        public Text text(String text, float x, float y, float size, int alignment, float[] transform) {
            float scale = FontServices.transformScale(transform, RenderConstants.f(2840336), RenderConstants.f(2840340), RenderConstants.f(2840344), (float)RenderHooks.canvasScale());
            final FontServices.Iterator iterator = new FontServices.Iterator(this.face, x * scale, y * scale, text.getBytes(StandardCharsets.UTF_8), size * scale, 0.0f, 0.0f, alignment, 2, true, this.atlas.stash.inverseWidth, this.atlas.stash.inverseHeight);
            final ArrayList<Batch> batches = new ArrayList<Batch>();
            final Engine engine = this;
            float end = FontServices.drawText(iterator, x, scale, IDENTITY, new FontServices.TextBackend(){
                private float[] reserved;

                @Override
                public boolean reserve(int count) {
                    this.reserved = new float[count * 4];
                    return this.reserved.length >= count * 4;
                }

                @Override
                public boolean allocateTextAtlas() {
                    boolean result = FontAtlasService.allocate(atlas);
                    if (result) {
                        iterator.inverseWidth = engine.atlas.stash.inverseWidth;
                        iterator.inverseHeight = engine.atlas.stash.inverseHeight;
                    }
                    return result;
                }

                @Override
                public void draw(List<float[]> vertices) {
                    if (!vertices.isEmpty()) {
                        this.uploadDirtyTexture();
                        int offset = 0;
                        for (float[] vertex : vertices) {
                            for (float value : vertex) {
                                this.reserved[offset++] = value;
                            }
                        }
                        int texture = engine.atlas.textures[engine.atlas.index];
                        batches.add(new Batch(texture, engine.atlas.stash.width, engine.atlas.stash.height, (byte[])images.get(texture), (int[])versions.get(texture), vertices));
                    }
                }

                @Override
                public void uploadDirtyTexture() {
                    FontGlyphCache.Stash cache = engine.atlas.stash.cache;
                    if (engine.atlas.stash.dirty()) {
                        engine.atlas.driver.upload(engine.atlas.textures[engine.atlas.index], cache.dirtyX, cache.dirtyY, cache.dirtyRight - cache.dirtyX, cache.dirtyBottom - cache.dirtyY, cache.pixels);
                    }
                    engine.atlas.stash.clean();
                }
            }, new FontServices.TextStats());
            return new Text(text, batches, end);
        }
    }

    public strictfp static final class Batch {
        public final int texture;
        public final int width;
        public final int height;
        public final byte[] pixels;
        public final List<float[]> vertices;
        final int[] version;

        Batch(int texture, int width, int height, byte[] pixels, List<float[]> vertices) {
            this(texture, width, height, pixels, new int[1], vertices);
        }

        Batch(int texture, int width, int height, byte[] pixels, int[] version, List<float[]> vertices) {
            this.texture = texture;
            this.width = width;
            this.height = height;
            this.pixels = pixels;
            this.version = version;
            this.vertices = new ArrayList<float[]>();
            for (float[] vertex : vertices) {
                this.vertices.add((float[])vertex.clone());
            }
        }
    }
}

