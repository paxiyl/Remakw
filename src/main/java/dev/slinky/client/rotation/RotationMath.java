package dev.slinky.client.rotation;

import dev.slinky.client.RecoveredMath;
import dev.slinky.client.numeric.FloatNumeric;
import dev.slinky.client.numeric.FloatTrigonometry;
import dev.slinky.client.numeric.NumericServices;
import net.minecraft.util.Vec3;

public strictfp final class RotationMath {
    private RotationMath() {
    }

    public static float sine(float radians) {
        return FloatTrigonometry.sine(radians);
    }

    public static float cosine(float radians) {
        return FloatTrigonometry.cosine(radians);
    }

    public static double atan2(double first, double second) {
        return NumericServices.atan2(first, second);
    }

    public static float atan2(float first, float second) {
        return NumericServices.atan2f(first, second);
    }

    public static float atan2f(float first, float second) {
        return NumericServices.atan2f(first, second);
    }

    public static double hypot(double first, double second) {
        return NumericServices.hypot(first, second);
    }

    public static float abs(float value) {
        return Float.intBitsToFloat(Float.floatToRawIntBits(value) & Integer.MAX_VALUE);
    }

    public static float min(float a, float b) {
        return a < b ? a : b;
    }

    public static float max(float a, float b) {
        return a > b ? a : b;
    }

    public static double min(double a, double b) {
        return a < b ? a : b;
    }

    public static double max(double a, double b) {
        return a > b ? a : b;
    }

    public static float clamp(float low, float high, float value) {
        return value < low ? low : RotationMath.min(high, value);
    }

    public static double clamp(double low, double high, double value) {
        return value < low ? low : RotationMath.min(high, value);
    }

    public static float wrap(float angle) {
        float result = FloatNumeric.remainder(angle, 360.0f);
        if (result >= 180.0f) {
            result += -360.0f;
        } else if (result < -180.0f) {
            result += 360.0f;
        }
        return result;
    }

    public static float[] angles(Vec3 from, Vec3 to) {
        double x = to.field_72450_a - from.field_72450_a;
        double y = to.field_72448_b - from.field_72448_b;
        double z = to.field_72449_c - from.field_72449_c;
        double horizontal = Math.sqrt(x * x + z * z);
        float yaw = (float)(RotationMath.atan2(z, x) * 180.0 / Math.PI + -90.0);
        float pitch = (float)(RotationMath.atan2(y, horizontal) * -180.0 / Math.PI);
        return new float[]{yaw, pitch};
    }

    public static Vec3 interpolate(Vec3 a, Vec3 b, double fraction) {
        return new Vec3(fraction * (b.field_72450_a - a.field_72450_a) + a.field_72450_a, fraction * (b.field_72448_b - a.field_72448_b) + a.field_72448_b, (b.field_72449_c - a.field_72449_c) * fraction + a.field_72449_c);
    }

    public static double distance(Vec3 a, Vec3 b) {
        double x = a.field_72450_a - b.field_72450_a;
        double y = a.field_72448_b - b.field_72448_b;
        double z = a.field_72449_c - b.field_72449_c;
        return Math.sqrt(z * z + (x * x + y * y));
    }

    public static double[] movement(float yaw, float forward, float sideways, float speed) {
        float s = sideways * 0.98f;
        float f = forward * 0.98f;
        float squared = s * s + f * f;
        if (1.0E-4f > squared) {
            return new double[]{0.0, 0.0};
        }
        float scale = speed;
        float length = RotationMath.max(1.0f, (float)Math.sqrt(squared));
        float angle = (float)((double)yaw * Math.PI / 180.0);
        float sin = RotationMath.sine(angle);
        float cos = RotationMath.cosine(angle);
        return new double[]{(s *= (scale /= length)) * cos - (f *= scale) * sin, f * cos + s * sin};
    }

    public static float magnitude(float yaw, float pitch) {
        return RecoveredMath.floatDistance(yaw, pitch);
    }

    public static int tieHash(int entityId, long counter) {
        int x = entityId + (int)counter;
        x ^= x >>> 16;
        x *= 73244475;
        x ^= x >>> 16;
        return (x *= 73244475) ^ x >>> 16;
    }
}

