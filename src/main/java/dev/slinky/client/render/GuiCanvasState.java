package dev.slinky.client.render;

import dev.slinky.client.numeric.FloatTrigonometry;
import dev.slinky.client.render.CanvasPath;
import dev.slinky.client.render.RenderConstants;
import dev.slinky.client.render.RenderMath;
import java.util.List;
import java.util.Objects;

public strictfp final class GuiCanvasState {
    private final State[] states = new State[33];
    private int depth;

    public GuiCanvasState(State initial) {
        this.states[0] = Objects.requireNonNull(initial).copy();
        this.depth = 1;
    }

    public State selected() {
        return this.states[this.depth - 1];
    }

    public int depth() {
        return this.depth;
    }

    public void save() {
        if (this.depth <= 31) {
            this.states[this.depth] = this.selected().copy();
            ++this.depth;
        }
    }

    public void restore() {
        if (this.depth >= 2) {
            --this.depth;
        }
    }

    public void translate(float x, float y) {
        float[] m = this.selected().transform;
        float a = m[0];
        float b = m[1];
        float c = m[2];
        float d = m[3];
        float tx = m[4];
        float ty = m[5];
        m[0] = c * 0.0f + a;
        m[1] = d * 0.0f + b;
        m[2] = 0.0f * a + c;
        m[3] = 0.0f * b + d;
        m[4] = x * a + y * c + tx;
        m[5] = x * b + y * d + ty;
    }

    public void scale(float x, float y) {
        float[] m = this.selected().transform;
        float a = m[0];
        float b = m[1];
        float c = m[2];
        float d = m[3];
        float tx = m[4];
        float ty = m[5];
        float zc = c * 0.0f;
        float zd = d * 0.0f;
        m[0] = zc + x * a;
        m[1] = zd + x * b;
        m[2] = y * c + 0.0f * a;
        m[3] = y * d + 0.0f * b;
        m[4] = a * 0.0f + zc + tx;
        m[5] = b * 0.0f + zd + ty;
    }

    public void scissor(float x, float y, float width, float height) {
        State s = this.selected();
        float[] m = s.transform;
        float[] r = s.scissor;
        float w = RenderMath.max(0.0f, width);
        float h = RenderMath.max(0.0f, height);
        float half = RenderConstants.f(2839408);
        float cx = w * half + x;
        float cy = h * half + y;
        r[0] = m[2] * 0.0f + m[0];
        r[1] = m[3] * 0.0f + m[1];
        r[2] = 0.0f * m[0] + m[2];
        r[3] = 0.0f * m[1] + m[3];
        r[4] = cx * m[0] + cy * m[2] + m[4];
        r[5] = cx * m[1] + cy * m[3] + m[5];
        s.scissorExtent[0] = w * RenderConstants.f(2839432);
        s.scissorExtent[1] = h * RenderConstants.f(2839436);
    }

    private static Paint color(float[] rgba, int identity) {
        Paint p = new Paint();
        for (int i = 0; i < 4; ++i) {
            p.transform[i] = RenderConstants.f(identity + i * 4);
        }
        p.feather = 1.0f;
        System.arraycopy(rgba, 0, p.inner, 0, 4);
        System.arraycopy(rgba, 0, p.outer, 0, 4);
        return p;
    }

    public void fillColor(float[] rgba) {
        float[] copy = (float[])rgba.clone();
        this.selected().fill = GuiCanvasState.color(copy, 2839184);
    }

    public void strokeColor(float[] rgba) {
        float[] copy = (float[])rgba.clone();
        this.selected().stroke = GuiCanvasState.color(copy, 2839168);
    }

    public void fillPaint(Paint incoming) {
        Paint p = incoming.copy();
        float[] a = (float[])incoming.transform.clone();
        float[] m = this.selected().transform;
        float tx = a[4] * m[0] + a[5] * m[2] + m[4];
        float ty = a[4] * m[1] + a[5] * m[3] + m[5];
        p.transform[0] = a[0] * m[0] + a[1] * m[2];
        p.transform[1] = a[0] * m[1] + a[1] * m[3];
        p.transform[2] = a[2] * m[0] + a[3] * m[2];
        p.transform[3] = a[2] * m[1] + a[3] * m[3];
        p.transform[4] = tx;
        p.transform[5] = ty;
        this.selected().fill = p;
    }

    public static Paint imagePaint(float x, float y, float width, float height, float rotation, int id, float alpha) {
        Paint p = new Paint();
        float cosine = FloatTrigonometry.cosine(rotation);
        float sine = FloatTrigonometry.sine(rotation);
        p.transform[0] = cosine;
        p.transform[1] = sine;
        p.transform[2] = Float.intBitsToFloat(Float.floatToRawIntBits(sine) ^ RenderConstants.i(2839376));
        p.transform[3] = cosine;
        p.transform[4] = x;
        p.transform[5] = y;
        p.extent[0] = width;
        p.extent[1] = height;
        p.image = id;
        p.inner[0] = p.outer[0] = RenderConstants.f(2839392);
        p.inner[1] = p.outer[1] = RenderConstants.f(2839396);
        p.outer[2] = 1.0f;
        p.inner[2] = 1.0f;
        p.inner[3] = p.outer[3] = alpha;
        return p;
    }

    public static Paint linearGradient(float sx, float sy, float ex, float ey, float[] inner, float[] outer) {
        float oy;
        Paint p = new Paint();
        float x = ex - sx;
        float y = ey - sy;
        float length = (float)StrictMath.sqrt(x * x + y * y);
        boolean regular = length > RenderConstants.f(2839200);
        float extent = RenderConstants.f(2839264) * length;
        float feather = RenderMath.max(RenderConstants.f(2839272), length);
        float nx = x / length;
        float ny = y / length;
        if (!regular) {
            nx = 0.0f;
            ny = 0.0f;
        }
        float ox = regular ? nx : RenderConstants.f(2839216);
        p.transform[0] = oy = regular ? ny : RenderConstants.f(2839220);
        p.transform[1] = Float.intBitsToFloat(Float.floatToRawIntBits(nx) ^ RenderConstants.i(2839232));
        p.transform[2] = ox;
        p.transform[3] = oy;
        p.transform[4] = RenderConstants.f(2839248) * ox + sx;
        p.transform[5] = RenderConstants.f(2839252) * oy + sy;
        p.extent[0] = Float.intBitsToFloat(1203982336);
        p.extent[1] = extent + RenderConstants.f(2839268);
        p.feather = feather;
        System.arraycopy(inner, 0, p.inner, 0, 4);
        System.arraycopy(outer, 0, p.outer, 0, 4);
        return p;
    }

    public void fill(CanvasPath path, Backend backend, Stats stats, boolean canvasAntialias) {
        State s = this.selected();
        Paint p = s.fill.copy();
        path.flatten();
        path.expandFill(canvasAntialias && s.shapeAntialias != 0 ? path.fringe : 0.0f);
        p.inner[3] = p.inner[3] * s.alpha;
        p.outer[3] = s.alpha * p.outer[3];
        backend.fill(p, (int[])s.composite.clone(), (float[])s.scissor.clone(), (float[])s.scissorExtent.clone(), path.fringe, path.paths(), (float[])path.bounds.clone());
        for (CanvasPath.Path item : path.paths()) {
            stats.fillTriangles += item.fill.size() + item.stroke.size() - 4;
            stats.drawCalls += 2;
        }
    }

    public void stroke(CanvasPath path, Backend backend, Stats stats, boolean canvasAntialias) {
        State s = this.selected();
        float[] m = s.transform;
        float x = (float)StrictMath.sqrt(m[0] * m[0] + m[2] * m[2]);
        float y = (float)StrictMath.sqrt(m[1] * m[1] + m[3] * m[3]);
        float width = (y + x) * RenderConstants.f(2840064) * s.lineWidth;
        float clamped = RenderMath.min(RenderConstants.f(2840068), width);
        width = width < 0.0f ? 0.0f : clamped;
        Paint p = s.stroke.copy();
        float drawn = path.fringe;
        if (drawn > width) {
            float ratio = width / drawn;
            float maximum = RenderMath.min(RenderConstants.f(2840072), ratio);
            ratio = ratio < 0.0f ? 0.0f : maximum;
            ratio *= ratio;
            p.inner[3] = p.inner[3] * ratio;
            p.outer[3] = p.outer[3] * ratio;
        } else {
            drawn = width;
        }
        p.inner[3] = p.inner[3] * s.alpha;
        p.outer[3] = p.outer[3] * s.alpha;
        path.flatten();
        float aa = canvasAntialias && s.shapeAntialias != 0 ? path.fringe : 0.0f;
        path.expandStroke(RenderConstants.f(2840064) * drawn, aa, s.cap, s.join, s.miter);
        backend.stroke(p, (int[])s.composite.clone(), (float[])s.scissor.clone(), (float[])s.scissorExtent.clone(), path.fringe, drawn, path.paths());
        for (CanvasPath.Path item : path.paths()) {
            stats.strokeTriangles += item.stroke.size() - 2;
            ++stats.drawCalls;
        }
    }

    public strictfp static final class Stats {
        public int drawCalls;
        public int fillTriangles;
        public int strokeTriangles;
    }

    public strictfp static final class State {
        public final float[] transform = new float[6];
        public final float[] scissor = new float[6];
        public final float[] scissorExtent = new float[2];
        public Paint fill = new Paint();
        public Paint stroke = new Paint();
        public float alpha;
        public float lineWidth;
        public float miter;
        public float fontSize;
        public float blur;
        public float spacing;
        public float lineHeight;
        public int alignment;
        public int font;
        public int cap;
        public int join;
        public int shapeAntialias;
        public final int[] composite = new int[4];

        public State copy() {
            State s = new State();
            System.arraycopy(this.transform, 0, s.transform, 0, 6);
            System.arraycopy(this.scissor, 0, s.scissor, 0, 6);
            System.arraycopy(this.scissorExtent, 0, s.scissorExtent, 0, 2);
            System.arraycopy(this.composite, 0, s.composite, 0, 4);
            s.fill = this.fill.copy();
            s.stroke = this.stroke.copy();
            s.alpha = this.alpha;
            s.lineWidth = this.lineWidth;
            s.miter = this.miter;
            s.fontSize = this.fontSize;
            s.blur = this.blur;
            s.spacing = this.spacing;
            s.lineHeight = this.lineHeight;
            s.alignment = this.alignment;
            s.font = this.font;
            s.cap = this.cap;
            s.join = this.join;
            s.shapeAntialias = this.shapeAntialias;
            return s;
        }
    }

    public strictfp static final class Paint {
        public final float[] transform = new float[6];
        public final float[] extent = new float[2];
        public final float[] inner = new float[4];
        public final float[] outer = new float[4];
        public float radius;
        public float feather;
        public int image;

        public Paint copy() {
            Paint p = new Paint();
            System.arraycopy(this.transform, 0, p.transform, 0, 6);
            System.arraycopy(this.extent, 0, p.extent, 0, 2);
            System.arraycopy(this.inner, 0, p.inner, 0, 4);
            System.arraycopy(this.outer, 0, p.outer, 0, 4);
            p.radius = this.radius;
            p.feather = this.feather;
            p.image = this.image;
            return p;
        }
    }

    public static interface Backend {
        public void fill(Paint var1, int[] var2, float[] var3, float[] var4, float var5, List<CanvasPath.Path> var6, float[] var7);

        public void stroke(Paint var1, int[] var2, float[] var3, float[] var4, float var5, float var6, List<CanvasPath.Path> var7);
    }
}

