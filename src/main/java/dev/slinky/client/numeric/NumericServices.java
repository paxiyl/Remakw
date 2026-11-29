package dev.slinky.client.numeric;

import java.util.Objects;

public final class NumericServices {
    public static final String CAPTURED_HYPOT = "0x13cfd0: ucrtbase.dll!hypot";
    public static final String CAPTURED_ATAN2 = "0x13cfb0: ucrtbase.dll!atan2";
    public static final String CAPTURED_ACOS = "0x13cfa0: ucrtbase.dll!acos";
    public static final String CAPTURED_ATAN2F = "0x13cfc0: ucrtbase.dll!atan2f";
    public static final String CAPTURED_ACOSF = "0x13d190: ucrtbase.dll!acosf";
    public static final String CAPTURED_POWF = "0x13cfe0: ucrtbase.dll!powf";
    private static volatile DoublePair pair = StrictMath::hypot;
    private static volatile DoublePair direction = StrictMath::atan2;
    private static volatile DoubleUnary projection = StrictMath::acos;
    private static volatile FloatPair floatDirection = (first, second) -> (float)StrictMath.atan2(first, second);
    private static volatile FloatUnary floatProjection = value -> (float)StrictMath.acos(value);
    private static volatile FloatPair scalar = (first, second) -> (float)StrictMath.pow(first, second);

    private NumericServices() {
    }

    public static double hypot(double first, double second) {
        return pair.call(first, second);
    }

    public static double atan2(double first, double second) {
        return direction.call(first, second);
    }

    public static double acos(double value) {
        return projection.call(value);
    }

    public static float atan2f(float first, float second) {
        return floatDirection.call(first, second);
    }

    public static float acosf(float value) {
        return floatProjection.call(value);
    }

    public static float powf(float first, float second) {
        return scalar.call(first, second);
    }

    public static DoublePair bindHypot(DoublePair endpoint) {
        DoublePair previous = pair;
        pair = Objects.requireNonNull(endpoint);
        return previous;
    }

    public static DoublePair bindAtan2(DoublePair endpoint) {
        DoublePair previous = direction;
        direction = Objects.requireNonNull(endpoint);
        return previous;
    }

    public static DoubleUnary bindAcos(DoubleUnary endpoint) {
        DoubleUnary previous = projection;
        projection = Objects.requireNonNull(endpoint);
        return previous;
    }

    public static FloatPair bindAtan2f(FloatPair endpoint) {
        FloatPair previous = floatDirection;
        floatDirection = Objects.requireNonNull(endpoint);
        return previous;
    }

    public static FloatUnary bindAcosf(FloatUnary endpoint) {
        FloatUnary previous = floatProjection;
        floatProjection = Objects.requireNonNull(endpoint);
        return previous;
    }

    public static FloatPair bindPowf(FloatPair endpoint) {
        FloatPair previous = scalar;
        scalar = Objects.requireNonNull(endpoint);
        return previous;
    }

    public static interface FloatUnary {
        public float call(float var1);
    }

    public static interface FloatPair {
        public float call(float var1, float var2);
    }

    public static interface DoubleUnary {
        public double call(double var1);
    }

    public static interface DoublePair {
        public double call(double var1, double var3);
    }
}

