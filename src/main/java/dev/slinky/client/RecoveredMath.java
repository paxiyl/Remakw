package dev.slinky.client;

public strictfp final class RecoveredMath {
    private RecoveredMath() {
    }

    public static float floatDistance(float first, float second) {
        int a = Float.floatToRawIntBits(first) & Integer.MAX_VALUE;
        int b = Float.floatToRawIntBits(second) & Integer.MAX_VALUE;
        if (a == 2139095040 || b == 2139095040) {
            return Float.POSITIVE_INFINITY;
        }
        if (a <= 2139095040 && b <= 2139095040) {
            double x = first;
            double y = second;
            return (float)Math.sqrt(x * x + y * y);
        }
        return Float.NaN;
    }

    public static int truncateInt(float value) {
        return !Float.isNaN(value) && !(value >= 2.1474836E9f) && !(value < -2.1474836E9f) ? (int)value : Integer.MIN_VALUE;
    }

    public static int truncateInt(double value) {
        return !Double.isNaN(value) && !(value >= 2.147483648E9) && !(value < -2.147483648E9) ? (int)value : Integer.MIN_VALUE;
    }

    public static long truncateLong(float value) {
        return !Float.isNaN(value) && !((double)value >= 9.223372036854776E18) && !((double)value < -9.223372036854776E18) ? (long)value : Long.MIN_VALUE;
    }

    public static long truncateLong(double value) {
        return !Double.isNaN(value) && !(value >= 9.223372036854776E18) && !(value < -9.223372036854776E18) ? (long)value : Long.MIN_VALUE;
    }

    public static float ceiling(float value) {
        int bits = Float.floatToRawIntBits(value);
        int exponent = bits >>> 23 & 0xFF;
        if (exponent >= 150) {
            return value;
        }
        if (exponent >= 127) {
            int mask = -1 << (22 - (bits >>> 23) & 0x1F);
            int fraction = ~mask;
            return (bits & fraction) == 0 ? value : Float.intBitsToFloat(bits + (bits < 0 ? 0 : fraction) & mask);
        }
        return Float.intBitsToFloat(bits < 0 ? Integer.MIN_VALUE : (bits == 0 ? 0 : 1065353216));
    }
}

