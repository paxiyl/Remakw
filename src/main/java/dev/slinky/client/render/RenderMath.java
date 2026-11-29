package dev.slinky.client.render;

import dev.slinky.client.render.RenderConstants;
import dev.slinky.setting.ColorSetting;

public strictfp final class RenderMath {
    private RenderMath() {
    }

    private static float model(float[] m, int i, float x, float y, float z) {
        return m[i + 8] * z + (m[i] * x + m[i + 4] * y) + m[i + 12];
    }

    private static float row(float[] m, int i, float x, float y, float z, float w) {
        return m[i + 12] * w + (m[i + 8] * z + (m[i] * x + m[i + 4] * y));
    }

    public static Projection project(double[] p, float[] model, float[] projection, float width, float height) {
        float mw;
        float mz;
        float my;
        float x = (float)p[0];
        float y = (float)p[1];
        float z = (float)p[2];
        float mx = RenderMath.model(model, 0, x, y, z);
        float w = RenderMath.row(projection, 3, mx, my = RenderMath.model(model, 1, x, y, z), mz = RenderMath.model(model, 2, x, y, z), mw = z * model[11] + (x * model[3] + y * model[7]) + model[15]);
        if (w == 0.0f) {
            return null;
        }
        float one = RenderConstants.f(1375232);
        float half = RenderConstants.f(1375236);
        float reciprocal = one / w * half;
        float depth = RenderMath.row(projection, 2, mx, my, mz, mw) * reciprocal + half;
        if (!(0.0f >= depth) && !(depth >= one)) {
            float py = RenderMath.row(projection, 1, mx, my, mz, mw) * reciprocal + half;
            float px = (mw * projection[12] + (mz * projection[8] + (mx * projection[0] + my * projection[4]))) * reciprocal + half;
            return new Projection(px * width, height - py * height, reciprocal);
        }
        return null;
    }

    public static float lerp(float a, float b, float t) {
        return a + t * (b - a);
    }

    public static double[] lerp(double[] a, double[] b, double t) {
        return new double[]{a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])};
    }

    public static double[] subtract(double[] a, double[] b) {
        return new double[]{a[0] - b[0], a[1] - b[1], a[2] - b[2]};
    }

    public static double[] add(double[] a, double[] b) {
        return new double[]{a[0] + b[0], a[1] + b[1], a[2] + b[2]};
    }

    public static double[] scale(double[] a, double n) {
        return new double[]{a[0] * n, a[1] * n, a[2] * n};
    }

    public static double distanceSquared(double[] a, double[] b) {
        double x = a[0] - b[0];
        double y = a[1] - b[1];
        double z = a[2] - b[2];
        return z * z + (x * x + y * y);
    }

    public static float min(float a, float b) {
        return a < b ? a : b;
    }

    public static float max(float a, float b) {
        return a > b ? a : b;
    }

    public static float clamp(float lo, float hi, float value) {
        return value < lo ? lo : RenderMath.min(hi, value);
    }

    public static float smooth(float value) {
        float square = value * value;
        return (RenderConstants.f(1304788) - (value + value)) * square;
    }

    public static int compareDistance(float a, float b) {
        return Float.compare(b, a);
    }

    public static ColorSetting.Value blend(ColorSetting.Value a, ColorSetting.Value b, float t) {
        return new ColorSetting.Value(RenderMath.lerp(a.red, b.red, t), RenderMath.lerp(a.green, b.green, t), RenderMath.lerp(a.blue, b.blue, t));
    }

    public static boolean visibleBounds(float minx, float miny, float maxx, float maxy, float width, float height) {
        return !((0.0f > minx || 0.0f > miny || minx > width || miny > height) && (0.0f > maxx || maxx > width || 0.0f > maxy || maxy > height));
    }

    public static boolean catalogCharacter(int character) {
        int b = character & 0xFF;
        return ((b & 0xDF) + 191 & 0xFF) < 26 || b == 32 || (b - 48 & 0xFF) < 10;
    }

    public strictfp static final class Rect {
        public final float x;
        public final float y;
        public final float width;
        public final float height;

        public Rect(float x, float y, float w, float h) {
            this.x = x;
            this.y = y;
            this.width = w;
            this.height = h;
        }

        public boolean contains(float px, float py) {
            return px >= this.x && py >= this.y && this.x + this.width > px && this.y + this.height > py;
        }

        public Rect inset(float amount) {
            return new Rect(amount + this.x, amount + this.y, this.width - (amount + amount), this.height - (amount + amount));
        }
    }

    public strictfp static final class Projection {
        public final float x;
        public final float y;
        public final float reciprocal;

        public Projection(float x, float y, float reciprocal) {
            this.x = x;
            this.y = y;
            this.reciprocal = reciprocal;
        }
    }
}

