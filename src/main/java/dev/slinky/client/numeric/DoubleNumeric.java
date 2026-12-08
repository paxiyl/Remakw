package dev.slinky.client.numeric;

import dev.slinky.client.numeric.NumericConstants;

public strictfp final class DoubleNumeric {
    private DoubleNumeric() {
    }

    private static long c(int address) {
        return NumericConstants.longAt(address);
    }

    private static double d(int address) {
        return NumericConstants.doubleAt(address);
    }

    public static long upperProduct(long a, long b) {
        long al = a & 0xFFFFFFFFL;
        long bl = b & 0xFFFFFFFFL;
        long ah = a >>> 32;
        long bh = b >>> 32;
        long low = al * bl;
        long left = ah * bl;
        long right = al * bh;
        long middle = (low >>> 32) + (left & 0xFFFFFFFFL) + (right & 0xFFFFFFFFL);
        return ah * bh + (left >>> 32) + (right >>> 32) + (middle >>> 32);
    }

    public static double invalid(double input) {
        long bits = Double.doubleToRawLongBits(input);
        return Double.longBitsToDouble(Long.compareUnsigned(bits & Long.MAX_VALUE, 0x7FF0000000000000L) > 0 ? bits | 0x8000000000000L : -2251799813685248L);
    }

    public static double sqrt(double input) {
        long bits = Double.doubleToRawLongBits(input);
        long exponent = bits >>> 52;
        if (Long.compareUnsigned(exponent - 2047L, -2046L) < 0) {
            if (input == 0.0 || bits == 0x7FF0000000000000L) {
                return input;
            }
            if (Long.compareUnsigned(bits, 0x7FF0000000000000L) > 0) {
                return DoubleNumeric.invalid(input);
            }
            bits = Double.doubleToRawLongBits(input *= DoubleNumeric.d(2864952));
            exponent = (bits >>> 52) - 52L;
        }
        long significand = bits << 11 | Long.MIN_VALUE;
        if ((exponent & 1L) != 0L) {
            significand = bits << 10 & 0x7FFFFFFFFFFFFC00L;
        }
        long reciprocal = (long)NumericConstants.shortAt(2875200 + 2 * (int)(bits >>> 46 & 0x7FL)) << 16;
        long root = (significand >>> 32) * reciprocal >>> 32;
        long square = root * reciprocal >>> 32;
        int correction = -1073741824 - (int)square;
        reciprocal = reciprocal * ((long)correction & 0xFFFFFFFFL) >>> 31 & 0xFFFFFFFEL;
        root = root * ((long)correction & 0xFFFFFFFFL) >>> 31 & 0xFFFFFFFEL;
        correction = -1073741824 - (int)(root * reciprocal >>> 32);
        long inverse = 2L * ((long)correction & 0xFFFFFFFFL) * reciprocal & 0xFFFFFFFE00000000L;
        root = DoubleNumeric.upperProduct(inverse, significand);
        root = DoubleNumeric.upperProduct(root, -4611686018427387904L - DoubleNumeric.upperProduct(root, inverse));
        root = root - 2L >>> 9;
        long residual = root * root - (significand <<= 42) + root;
        long rounded = root + (residual >>> 63);
        long test = root + residual;
        long result = 2303591209400008704L + (exponent << 51) & 0xFFF0000000000000L | rounded & 0xFFFFFFFFFFFFFL;
        double value = Double.longBitsToDouble(result);
        if (++test != 0L) {
            long adjustment = 0x10000000000000L | (test ^ residual) & Long.MIN_VALUE;
            value += Double.longBitsToDouble(adjustment);
        }
        return value;
    }

    public static double scale(double value, int amount) {
        int effective;
        int high;
        long bits = Double.doubleToRawLongBits(value);
        int stored = (int)(bits >>> 52 & 0x7FFL);
        if (stored == 2047) {
            return value;
        }
        long sign = bits & Long.MIN_VALUE;
        long doubled = bits * 2L;
        int n = high = doubled != 0L ? 63 - Long.numberOfLeadingZeros(doubled) : 127;
        effective = stored != 0 ? stored : (doubled != 0L ? high - 52 : -53);
        if (amount >= 0) {
            if (amount > 2046 - effective) {
                return Double.longBitsToDouble(bits & DoubleNumeric.c(2863232) | DoubleNumeric.c(2863248));
            }
            int adjusted = effective + amount;
            if (adjusted <= 0) {
                return Double.longBitsToDouble(bits << amount | sign);
            }
            if (effective > 0) {
                return Double.longBitsToDouble(bits + ((long)amount << 52));
            }
            long fraction = bits << 1 - effective & 0xFFFFFFFFFFFFFL;
            return Double.longBitsToDouble(fraction | (long)adjusted << 52 | sign);
        }
        int positive = -amount;
        if (amount > -effective) {
            return Double.longBitsToDouble(bits - (((long)positive & 0xFFFFFFFFL) << 52));
        }
        if (amount < -52 - effective) {
            return Double.longBitsToDouble(sign);
        }
        int sum = amount + effective;
        int shift = (Integer.compareUnsigned(positive, 1 - sum) < 0 ? positive : 1 - sum) - 1 & 0x3F;
        boolean tie = Long.numberOfTrailingZeros(bits) == shift;
        long significand = bits & 0xFFFFFFFFFFFFFL | (effective > 0 ? 0x10000000000000L : 0L);
        long rounded = (significand >>> shift) + 1L >>> 1;
        return Double.longBitsToDouble(bits & DoubleNumeric.c(2863232) | (rounded &= (tie ? 1L : 0L) ^ 0xFFFFFFFFFFFFFFFFL) & DoubleNumeric.c(2863216));
    }

    public static double floor(double value) {
        long bits = Double.doubleToRawLongBits(value);
        long exponent = bits >>> 52 & 0x7FFL;
        if (exponent < 1075L && value != 0.0) {
            double correction;
            double positive = DoubleNumeric.d(2868888);
            double negative = DoubleNumeric.d(2868896);
            double minusOne = DoubleNumeric.d(2868904);
            boolean below = bits < 0L;
            double d = correction = below ? positive + (negative + value) - value : positive + value + negative - value;
            if (exponent <= 1022L) {
                return below ? minusOne : 0.0;
            }
            double integer = value + correction;
            return correction > 0.0 ? integer + minusOne : integer;
        }
        return value;
    }

    public static double remainder(double first, double second) {
        long x = Double.doubleToRawLongBits(first);
        long y = Double.doubleToRawLongBits(second);
        long sign = x & Long.MIN_VALUE;
        long dividend = x & Long.MAX_VALUE;
        long divisor = y & Long.MAX_VALUE;
        int dividendExponent = (int)(dividend >>> 52);
        int divisorExponent = (int)(divisor >>> 52);
        if (divisor != 0L && divisor <= 0x7FF0000000000000L && dividendExponent != 2047) {
            if (dividend <= divisor) {
                return dividend == divisor ? Double.longBitsToDouble(sign) : first;
            }
            if (dividendExponent != 0) {
                dividend = dividend & 0xFFFFFFFFFFFFFL | 0x10000000000000L;
            } else {
                dividendExponent = 1;
                while (dividend < 0x10000000000000L) {
                    dividend <<= 1;
                    --dividendExponent;
                }
            }
            if (divisorExponent != 0) {
                divisor = divisor & 0xFFFFFFFFFFFFFL | 0x10000000000000L;
            } else {
                divisorExponent = 1;
                while (divisor < 0x10000000000000L) {
                    divisor <<= 1;
                    --divisorExponent;
                }
            }
            while (dividendExponent > divisorExponent) {
                if (dividend >= divisor && (dividend -= divisor) == 0L) {
                    return Double.longBitsToDouble(sign);
                }
                dividend <<= 1;
                --dividendExponent;
            }
            if (dividend >= divisor && (dividend -= divisor) == 0L) {
                return Double.longBitsToDouble(sign);
            }
            while (dividend < 0x10000000000000L) {
                dividend <<= 1;
                --dividendExponent;
            }
            dividend = dividendExponent > 0 ? dividend - 0x10000000000000L | (long)dividendExponent << 52 : (dividend >>>= 1 - dividendExponent);
            return Double.longBitsToDouble(dividend | sign);
        }
        if (dividend > 0x7FF0000000000000L) {
            return DoubleNumeric.invalid(first);
        }
        return divisor > 0x7FF0000000000000L ? DoubleNumeric.invalid(second) : Double.longBitsToDouble(-2251799813685248L);
    }
}

