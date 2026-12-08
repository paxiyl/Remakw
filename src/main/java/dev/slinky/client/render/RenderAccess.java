package dev.slinky.client.render;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.hook.GlStateScope;
import dev.slinky.client.render.CanvasFonts;
import dev.slinky.client.render.CanvasPath;
import dev.slinky.client.render.DrawPlan;
import dev.slinky.client.render.GlCanvasBackend;
import dev.slinky.client.render.GuiCanvasState;
import dev.slinky.client.render.RenderMath;
import dev.slinky.inject.ReflectionHelper;
import dev.slinky.setting.ColorSetting;
import java.lang.reflect.Method;
import java.nio.FloatBuffer;
import java.util.ArrayDeque;
import java.util.Iterator;
import java.util.Objects;
import java.util.TreeSet;
import java.util.function.Consumer;
import java.util.function.DoubleSupplier;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.EntityRenderer;
import net.minecraft.client.renderer.GlStateManager;
import net.minecraft.client.renderer.RenderHelper;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.entity.projectile.EntityArrow;
import net.minecraft.item.ItemStack;
import net.minecraft.scoreboard.ScorePlayerTeam;
import org.lwjgl.BufferUtils;
import org.lwjgl.opengl.GL11;

public final class RenderAccess {
    private static float[] model;
    private static float[] projection;
    private static Consumer<DrawPlan> sink;
    private static DoubleSupplier clock;
    private static Method fovModifier;

    private RenderAccess() {
    }

    public static double now() {
        return clock.getAsDouble();
    }

    public static DoubleSupplier bindClock(DoubleSupplier next) {
        DoubleSupplier previous = clock;
        clock = Objects.requireNonNull(next);
        return previous;
    }

    public static Consumer<DrawPlan> bindSink(Consumer<DrawPlan> next) {
        Consumer<DrawPlan> previous = sink;
        sink = Objects.requireNonNull(next);
        return previous;
    }

    public static void submit(SemanticEvent event, DrawPlan plan) {
        if (!event.cancelled) {
            sink.accept(plan);
        }
    }

    public static void captureWorldProjection() {
        FloatBuffer m = BufferUtils.createFloatBuffer((int)16);
        FloatBuffer p = BufferUtils.createFloatBuffer((int)16);
        GL11.glGetFloat((int)2982, (FloatBuffer)m);
        GL11.glGetFloat((int)2983, (FloatBuffer)p);
        float[] ma = new float[16];
        float[] pa = new float[16];
        m.get(ma);
        p.get(pa);
        model = ma;
        projection = pa;
    }

    public static void setProjection(float[] m, float[] p) {
        model = (float[])m.clone();
        projection = (float[])p.clone();
    }

    public static void clearProjection() {
        projection = null;
        model = null;
    }

    public static void releaseCanvasResources() {
        CanvasFonts.release();
    }

    public static Frame frame(ClientContext c, SemanticEvent e) {
        return model != null && projection != null && e.renderWidth > 0.0f && e.renderHeight > 0.0f ? new Frame(e.renderWidth, e.renderHeight, model, projection, new double[]{e.cameraX, e.cameraY, e.cameraZ}) : null;
    }

    public static Frame fixtureFrame(float width, float height, float[] m, float[] p, double[] camera) {
        return new Frame(width, height, m, p, camera);
    }

    public static double[] position(Entity e) {
        return new double[]{e.field_70165_t, e.field_70163_u, e.field_70161_v};
    }

    public static double[] previous(Entity e) {
        return new double[]{e.field_70169_q, e.field_70167_r, e.field_70166_s};
    }

    public static boolean arrowInGround(EntityArrow arrow) {
        try {
            return ReflectionHelper.findField(EntityArrow.class, "inGround", "field_70254_i").getBoolean(arrow);
        }
        catch (IllegalAccessException var2) {
            throw new IllegalStateException(var2);
        }
    }

    public static float width(ClientContext c, String text) {
        return c.minecraft().field_71466_p.func_78256_a(text);
    }

    public static float textHeight(ClientContext c) {
        return c.minecraft().field_71466_p.field_78288_b;
    }

    public static float fov(ClientContext c, float partial) {
        if (fovModifier == null) {
            fovModifier = ReflectionHelper.findMethod(EntityRenderer.class, null, new String[]{"getFOVModifier", "func_78481_a"}, Float.TYPE, Boolean.TYPE);
        }
        try {
            return ((Float)fovModifier.invoke((Object)c.minecraft().field_71460_t, Float.valueOf(partial), true)).floatValue();
        }
        catch (ReflectiveOperationException var3) {
            throw new IllegalStateException(var3);
        }
    }

    public static ColorSetting.Value nameColor(EntityPlayer player) {
        String prefix = player.func_96124_cp() instanceof ScorePlayerTeam ? ((ScorePlayerTeam)player.func_96124_cp()).func_96668_e() : "";
        int index = -1;
        int i = 0;
        while (i + 1 < prefix.length()) {
            int code;
            if (prefix.charAt(i) == '\u00a7' && (code = "0123456789abcdef".indexOf(Character.toLowerCase(prefix.charAt(i + 1)))) >= 0) {
                index = code;
            }
            ++i;
        }
        int rgb = index < 0 ? 0xFFFFFF : Minecraft.func_71410_x().field_71466_p.func_175064_b("0123456789abcdef".charAt(index));
        return new ColorSetting.Value((float)(rgb >>> 16 & 0xFF) / 255.0f, (float)(rgb >>> 8 & 0xFF) / 255.0f, (float)(rgb & 0xFF) / 255.0f);
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    private static void execute(DrawPlan plan) {
        try (GlStateScope attributes = GlStateScope.open();){
            GL11.glPushMatrix();
            GuiCanvasState canvas = RenderAccess.canvas();
            GuiCanvasState.Stats stats = new GuiCanvasState.Stats();
            GlCanvasBackend backend = new GlCanvasBackend();
            int pushes = 0;
            float alpha = 1.0f;
            float savedItemDepth = Minecraft.func_71410_x().func_175599_af().field_77023_b;
            ArrayDeque<Float> alphas = new ArrayDeque<Float>();
            try {
                GlStateManager.func_179147_l();
                GlStateManager.func_179120_a((int)770, (int)771, (int)1, (int)771);
                GlStateManager.func_179090_x();
                for (DrawPlan.Op op : plan.operations()) {
                    float[] v = op.values;
                    if (op.kind.equals("push")) {
                        GL11.glPushMatrix();
                        canvas.save();
                        ++pushes;
                        alphas.push(Float.valueOf(alpha));
                        continue;
                    }
                    if (op.kind.equals("pop")) {
                        if (pushes <= 0) {
                            throw new IllegalStateException("Unbalanced drawing matrix");
                        }
                        GL11.glPopMatrix();
                        canvas.restore();
                        --pushes;
                        alpha = ((Float)alphas.pop()).floatValue();
                        continue;
                    }
                    if (op.kind.equals("translate")) {
                        GL11.glTranslatef((float)v[0], (float)v[1], (float)v[2]);
                        canvas.translate(v[0], v[1]);
                        continue;
                    }
                    if (op.kind.equals("scale")) {
                        GL11.glScalef((float)v[0], (float)v[1], (float)v[2]);
                        canvas.scale(v[0], v[1]);
                        continue;
                    }
                    if (op.kind.equals("rotate")) {
                        GL11.glRotatef((float)v[0], (float)v[1], (float)v[2], (float)v[3]);
                        continue;
                    }
                    if (op.kind.equals("color")) {
                        GlStateManager.func_179131_c((float)v[0], (float)v[1], (float)v[2], (float)(v[3] * alpha));
                        canvas.fillColor(v);
                        canvas.strokeColor(v);
                        continue;
                    }
                    if (op.kind.equals("opacity")) {
                        canvas.selected().alpha = alpha = v[0];
                        continue;
                    }
                    if (op.kind.equals("screenClip")) {
                        GL11.glEnable((int)3089);
                        GL11.glScissor((int)((int)v[0]), (int)(Minecraft.func_71410_x().field_71440_d - (int)(v[1] + v[3])), (int)Math.max(0, (int)v[2]), (int)Math.max(0, (int)v[3]));
                        continue;
                    }
                    if (op.kind.equals("unclip")) {
                        GL11.glDisable((int)3089);
                        continue;
                    }
                    if (op.kind.equals("gradient")) {
                        GuiCanvasState.Paint paint = GuiCanvasState.linearGradient(v[0], v[1], v[0] + v[2], v[1], new float[]{v[4], v[5], v[6], v[7]}, new float[]{v[8], v[9], v[10], v[11]});
                        canvas.fillPaint(paint);
                        RenderAccess.shape(canvas, new CanvasPath(0.25f, 0.01f, 1.0f).rectangle(v[0], v[1], v[2], v[3]), false, backend, stats);
                        continue;
                    }
                    if (op.kind.equals("lineWidth")) {
                        GL11.glLineWidth((float)v[0]);
                        canvas.selected().lineWidth = v[0];
                        continue;
                    }
                    if (op.kind.equals("enable")) {
                        RenderAccess.capability((int)v[0], true);
                        continue;
                    }
                    if (op.kind.equals("disable")) {
                        RenderAccess.capability((int)v[0], false);
                        continue;
                    }
                    if (op.kind.equals("vertices2") && op.value == Boolean.TRUE) {
                        RenderAccess.shape(canvas, new CanvasPath(0.25f, 0.01f, 1.0f).command(0.0f, v[1], v[2], 1.0f, v[3], v[4]), true, backend, stats);
                        continue;
                    }
                    if (op.kind.startsWith("vertices")) {
                        int dimensions = op.kind.equals("vertices2") ? 2 : 3;
                        GL11.glBegin((int)((int)v[0]));
                        try {
                            for (int i = 1; i < v.length; i += dimensions) {
                                GL11.glVertex3f((float)v[i], (float)v[i + 1], (float)(dimensions == 3 ? v[i + 2] : 0.0f));
                            }
                            continue;
                        }
                        finally {
                            GL11.glEnd();
                            continue;
                        }
                    }
                    if (op.kind.equals("roundedRect") || op.kind.equals("roundedStroke")) {
                        RenderAccess.shape(canvas, new CanvasPath(0.25f, 0.01f, 1.0f).rounded(v[0], v[1], v[2], v[3], v[4], v[4], v[4], v[4]), op.kind.equals("roundedStroke"), backend, stats);
                        continue;
                    }
                    if (op.kind.equals("roundedRectVarying")) {
                        RenderAccess.shape(canvas, new CanvasPath(0.25f, 0.01f, 1.0f).rounded(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7]), false, backend, stats);
                        continue;
                    }
                    if (op.kind.equals("circle")) {
                        RenderAccess.shape(canvas, new CanvasPath(0.25f, 0.01f, 1.0f).ellipse(v[0], v[1], v[2], v[2]), false, backend, stats);
                        continue;
                    }
                    if (op.kind.equals("circleStroke")) {
                        RenderAccess.shape(canvas, new CanvasPath(0.25f, 0.01f, 1.0f).ellipse(v[0], v[1], v[2], v[2]), true, backend, stats);
                        continue;
                    }
                    if (op.kind.equals("pillGradient")) {
                        RenderAccess.pillGradient(canvas.selected().transform, v, alpha);
                        continue;
                    }
                    if (op.kind.equals("itemDepth")) {
                        Minecraft.func_71410_x().func_175599_af().field_77023_b = v[0];
                        continue;
                    }
                    if (op.kind.equals("text") && op.value instanceof CanvasFonts.Text) {
                        CanvasFonts.render((CanvasFonts.Text)op.value, Float.floatToRawIntBits(v[2]), alpha);
                        continue;
                    }
                    if (op.kind.equals("text")) {
                        GlStateManager.func_179098_w();
                        GL11.glPushMatrix();
                        try {
                            float factor = v[4] / (float)Minecraft.func_71410_x().field_71466_p.field_78288_b;
                            GL11.glTranslatef((float)v[0], (float)v[1], (float)0.0f);
                            GL11.glScalef((float)factor, (float)factor, (float)1.0f);
                            int color = Float.floatToRawIntBits(v[2]);
                            int opacity = (int)((float)(color >>> 24) * alpha);
                            Minecraft.func_71410_x().field_71466_p.func_175065_a((String)op.value, 0.0f, 0.0f, opacity << 24 | color & 0xFFFFFF, v[3] != 0.0f);
                            continue;
                        }
                        finally {
                            GL11.glPopMatrix();
                            GlStateManager.func_179090_x();
                            continue;
                        }
                    }
                    if (!op.kind.equals("item")) continue;
                    GlStateManager.func_179098_w();
                    RenderHelper.func_74520_c();
                    try {
                        Minecraft.func_71410_x().func_175599_af().func_180450_b((ItemStack)op.value, (int)v[0], (int)v[1]);
                        Minecraft.func_71410_x().func_175599_af().func_175030_a(Minecraft.func_71410_x().field_71466_p, (ItemStack)op.value, (int)v[0], (int)v[1]);
                    }
                    finally {
                        RenderHelper.func_74518_a();
                        GlStateManager.func_179090_x();
                    }
                }
            }
            finally {
                Minecraft.func_71410_x().func_175599_af().field_77023_b = savedItemDepth;
                while (pushes-- > 0) {
                    GL11.glPopMatrix();
                }
                GL11.glPopMatrix();
            }
        }
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    private static void pillGradient(float[] transform, float[] v, float alpha) {
        float x = v[0];
        float y = v[1];
        float width = v[2];
        float height = v[3];
        float radius = Math.max(0.0f, Math.min(v[4], Math.min(height, width) * 0.5f));
        int stops = (v.length - 5) / 4;
        if (stops >= 1 && !(width <= 0.0f) && !(height <= 0.0f)) {
            int i;
            TreeSet<Float> columns = new TreeSet<Float>();
            int capSteps = Math.max(4, (int)Math.ceil(radius * 2.0f));
            for (i = 0; i <= capSteps; ++i) {
                float inset = radius - radius * (float)Math.cos(1.5707963267948966 * (double)i / (double)capSteps);
                columns.add(Float.valueOf(x + inset));
                columns.add(Float.valueOf(x + width - inset));
            }
            for (i = 0; i < stops; ++i) {
                columns.add(Float.valueOf(x + (stops == 1 ? 0.0f : width * (float)i / (float)(stops - 1))));
            }
            float middle = y + height * 0.5f;
            float straight = height * 0.5f - radius;
            float[] color = new float[4];
            GL11.glShadeModel((int)7425);
            GL11.glPushMatrix();
            GL11.glLoadIdentity();
            GL11.glBegin((int)5);
            try {
                Iterator iterator = columns.iterator();
                while (iterator.hasNext()) {
                    float px = ((Float)iterator.next()).floatValue();
                    float dx = px < x + radius ? x + radius - px : (px > x + width - radius ? px - (x + width - radius) : 0.0f);
                    float half = straight + (float)Math.sqrt(Math.max(0.0f, radius * radius - dx * dx));
                    if (stops == 1) {
                        System.arraycopy(v, 5, color, 0, 4);
                    } else {
                        float position = Math.max(0.0f, Math.min(1.0f, (px - x) / width)) * (float)(stops - 1);
                        int index = Math.min(stops - 2, (int)position);
                        float f = position - (float)index;
                        for (int c = 0; c < 4; ++c) {
                            color[c] = v[5 + index * 4 + c] + (v[5 + (index + 1) * 4 + c] - v[5 + index * 4 + c]) * f;
                        }
                    }
                    GL11.glColor4f((float)color[0], (float)color[1], (float)color[2], (float)(color[3] * alpha));
                    RenderAccess.vertex(transform, px, middle - half);
                    RenderAccess.vertex(transform, px, middle + half);
                }
            }
            finally {
                GL11.glEnd();
                GL11.glPopMatrix();
            }
        }
    }

    private static void vertex(float[] m, float x, float y) {
        GL11.glVertex2f((float)(m[0] * x + m[2] * y + m[4]), (float)(m[1] * x + m[3] * y + m[5]));
    }

    private static void capability(int value, boolean enable) {
        switch (value) {
            case 2884: {
                if (enable) {
                    GlStateManager.func_179089_o();
                    break;
                }
                GlStateManager.func_179129_p();
                break;
            }
            case 2896: {
                if (enable) {
                    GlStateManager.func_179145_e();
                    break;
                }
                GlStateManager.func_179140_f();
                break;
            }
            case 2929: {
                if (enable) {
                    GlStateManager.func_179126_j();
                    break;
                }
                GlStateManager.func_179097_i();
                break;
            }
            case 3008: {
                if (enable) {
                    GlStateManager.func_179141_d();
                    break;
                }
                GlStateManager.func_179118_c();
                break;
            }
            case 3042: {
                if (enable) {
                    GlStateManager.func_179147_l();
                    break;
                }
                GlStateManager.func_179084_k();
                break;
            }
            case 3553: {
                if (enable) {
                    GlStateManager.func_179098_w();
                    break;
                }
                GlStateManager.func_179090_x();
                break;
            }
            default: {
                if (enable) {
                    GL11.glEnable((int)value);
                    break;
                }
                GL11.glDisable((int)value);
            }
        }
    }

    public static GuiCanvasState canvas() {
        GuiCanvasState.State initial = new GuiCanvasState.State();
        initial.transform[3] = 1.0f;
        initial.transform[0] = 1.0f;
        initial.alpha = 1.0f;
        initial.lineWidth = 1.0f;
        initial.miter = 10.0f;
        initial.cap = 0;
        initial.join = 1;
        initial.shapeAntialias = 1;
        initial.scissorExtent[1] = -1.0f;
        initial.scissorExtent[0] = -1.0f;
        initial.composite[0] = 770;
        initial.composite[2] = 1;
        initial.composite[3] = 771;
        initial.composite[1] = 771;
        return new GuiCanvasState(initial);
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    private static void shape(GuiCanvasState canvas, CanvasPath path, boolean stroke, GuiCanvasState.Backend backend, GuiCanvasState.Stats stats) {
        path.transform(canvas.selected().transform);
        GL11.glPushMatrix();
        try {
            GL11.glLoadIdentity();
            if (stroke) {
                canvas.stroke(path, backend, stats, true);
            } else {
                canvas.fill(path, backend, stats, true);
            }
        }
        finally {
            GL11.glPopMatrix();
        }
    }

    static {
        sink = RenderAccess::execute;
        clock = () -> (double)System.nanoTime() * 1.0E-9;
    }

    public static final class Frame {
        public final float width;
        public final float height;
        public final float[] model;
        public final float[] projection;
        public final double[] camera;

        private Frame(float w, float h, float[] m, float[] p, double[] c) {
            this.width = w;
            this.height = h;
            this.model = (float[])m.clone();
            this.projection = (float[])p.clone();
            this.camera = (double[])c.clone();
        }

        public RenderMath.Projection project(double[] relative) {
            return RenderMath.project(relative, this.model, this.projection, this.width, this.height);
        }
    }
}

