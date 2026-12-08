package dev.slinky.client.numeric;

import dev.slinky.client.RecoveredMath;
import dev.slinky.client.numeric.NumericConstants;

public strictfp final class FloatNumeric {
    private FloatNumeric() {
    }

    private static float c(int address) {
        return NumericConstants.floatAt(address);
    }

    private static long unsigned(int value) {
        return (long)value & 0xFFFFFFFFL;
    }

    public static float log(float input) {
        int offset;
        int bits = Float.floatToRawIntBits(input);
        if (bits < 0x800000) {
            if (input == 0.0f) {
                return FloatNumeric.c(2868468) / (input * input);
            }
            if (bits < 0) {
                return FloatNumeric.invalid(input);
            }
            float value = input * FloatNumeric.c(2868464);
            bits = Float.floatToRawIntBits(value);
            offset = -152;
        } else {
            if (Integer.compareUnsigned(bits, 0x7F7FFFFF) > 0) {
                return input;
            }
            if (bits == 1065353216) {
                return 0.0f;
            }
            offset = -127;
        }
        int exponent = ((bits += 4913933) >>> 23) + offset;
        bits = (bits & 0x7FFFFF) + 1060439283;
        float reduced = Float.intBitsToFloat(bits) + FloatNumeric.c(2868468);
        float denominator = FloatNumeric.c(2868472) + reduced;
        float ratio = reduced / denominator;
        float square = ratio * ratio;
        float fourth = square * square;
        float low = fourth * FloatNumeric.c(2868480);
        low += FloatNumeric.c(2868496);
        float high = fourth * FloatNumeric.c(2868484);
        high += FloatNumeric.c(2868500);
        low = square * low;
        high = fourth * high;
        float sum = high + low;
        float halfSquare = FloatNumeric.c(2868512) * reduced;
        sum += (halfSquare *= reduced);
        float exponentFloat = exponent;
        float correction = FloatNumeric.c(2868516) * exponentFloat;
        correction += (sum *= ratio);
        correction -= halfSquare;
        float result = exponentFloat * FloatNumeric.c(2868520);
        return result + (correction += reduced);
    }

    public static float invalid(float input) {
        int bits = Float.floatToRawIntBits(input);
        return Float.intBitsToFloat((bits & Integer.MAX_VALUE) > 2139095040 ? bits | 0x400000 : -4194304);
    }

    public static float sqrt(float input) {
        int bits = Float.floatToRawIntBits(input);
        if (Integer.compareUnsigned(bits - 2139095040, -2130706432) < 0) {
            if (input == 0.0f || bits == 2139095040) {
                return input;
            }
            if (Integer.compareUnsigned(bits, 2139095041) >= 0) {
                return FloatNumeric.invalid(input);
            }
            bits = Float.floatToRawIntBits(input *= FloatNumeric.c(2864960)) + -192937984;
        }
        int significand = bits << 8 | Integer.MIN_VALUE;
        if ((bits & 0x800000) != 0) {
            significand = bits << 7 & 0x7FFFFF80;
        }
        int exponent = (bits >>> 1) + 532676608 & 0x7F800000;
        long reciprocal = (long)NumericConstants.shortAt(2875200 + (bits >>> 16 & 0xFE)) << 16;
        long root = FloatNumeric.unsigned(significand) * reciprocal >>> 32;
        long square = root * reciprocal >>> 32;
        int correction = -1073741824 - (int)square;
        reciprocal = FloatNumeric.unsigned((int)(reciprocal * FloatNumeric.unsigned(correction) >>> 31) & 0xFFFFFFFE);
        root = FloatNumeric.unsigned((int)(root * FloatNumeric.unsigned(correction) >>> 31) & 0xFFFFFFFE);
        correction = -1073741824 - (int)(reciprocal * root >>> 32);
        int integer = (int)(FloatNumeric.unsigned(correction) * root >>> 32) - 1 >>> 6;
        int residual = integer * integer - (significand <<= 16) + integer;
        int rounded = integer + (residual >>> 31);
        int test = integer + residual;
        float value = Float.intBitsToFloat(exponent | rounded & 0x7FFFFF);
        int adjustment = (++test == 0 ? 0 : 0x1000000) | (test ^ residual) & Integer.MIN_VALUE;
        return value + Float.intBitsToFloat(adjustment);
    }

    public static float scale(float value, int power) {
        int nextExponent;
        int bits = Float.floatToRawIntBits(value);
        int magnitude = bits & Integer.MAX_VALUE;
        if (magnitude >= 2139095040) {
            return value;
        }
        int sign = bits & Integer.MIN_VALUE;
        int doubled = bits << 1;
        int exponent = doubled >>> 24;
        if (Integer.compareUnsigned(doubled, 0x1000000) < 0) {
            int highest = doubled != 0 ? 31 - Integer.numberOfLeadingZeros(doubled) : 63;
            exponent = (highest ^ 0xFFFFFFE0) + 9;
        }
        if (power >= 0) {
            if (power > 254 - exponent) {
                return Float.intBitsToFloat(sign | NumericConstants.intAt(2869408));
            }
        } else if (power <= -exponent) {
            if (power < -23 - exponent) {
                return Float.intBitsToFloat(sign);
            }
            int shift = Math.min(-power, 1 - (power + exponent)) - 1 & 0x1F;
            int tie = Integer.numberOfTrailingZeros(bits) == shift ? 1 : 0;
            int significand = bits & 0x7FFFFF | (exponent > 0 ? 0x800000 : 0);
            int rounded = (significand >>> shift) + 1 >>> 1;
            return Float.intBitsToFloat(sign | rounded & ~tie & 0x7FFFFF);
        }
        if ((nextExponent = power + exponent) <= 0) {
            return Float.intBitsToFloat(bits << power | sign);
        }
        if (exponent > 0) {
            return Float.intBitsToFloat(bits + (power << 23));
        }
        int fraction = bits << 1 - exponent & 0x7FFFFF;
        return Float.intBitsToFloat(nextExponent << 23 | fraction | sign);
    }

    public static float exp(float input) {
        int bits = Float.floatToRawIntBits(input);
        int magnitude = bits & Integer.MAX_VALUE;
        int negative = bits >>> 31;
        if (magnitude > 2139095040) {
            return input;
        }
        if (magnitude > 1118743631) {
            if (negative == 0 && magnitude >= 1118925336) {
                return input * FloatNumeric.c(2869328);
            }
            if (negative != 0 && magnitude > 1120924084) {
                return 0.0f;
            }
        }
        int power = 0;
        float high = input;
        float low = 0.0f;
        float reduced = input;
        if (magnitude > 1051816472) {
            if (magnitude <= 1065686418) {
                power = negative != 0 ? -1 : 1;
            } else {
                float multiple = FloatNumeric.c(2869340) * input;
                power = RecoveredMath.truncateInt(multiple += FloatNumeric.c(2875456 + negative * 4));
            }
            float converted = power;
            high = input + FloatNumeric.c(2869344) * converted;
            low = converted * FloatNumeric.c(2869348);
            reduced = high - low;
        } else if (magnitude <= 0x39000000) {
            return input + FloatNumeric.c(2869332);
        }
        float square = reduced * reduced;
        float correction = FloatNumeric.c(2869352) * square;
        correction += FloatNumeric.c(2869356);
        float denominatorCorrection = reduced - (correction *= square);
        float result = reduced * denominatorCorrection;
        result /= FloatNumeric.c(2869360) - denominatorCorrection;
        result -= low;
        result += high;
        result += FloatNumeric.c(2869332);
        return power != 0 ? FloatNumeric.scale(result, power) : result;
    }

    public static float round(float input) {
        int bits = Float.floatToRawIntBits(input);
        int exponent = bits >>> 23 & 0xFF;
        if (exponent >= 150) {
            return input;
        }
        float magnitude = Float.intBitsToFloat(bits & NumericConstants.intAt(2867584));
        float delta = FloatNumeric.c(2867600) + magnitude;
        if (exponent <= 125) {
            return input * 0.0f;
        }
        delta += FloatNumeric.c(2867604);
        if ((delta -= magnitude) > FloatNumeric.c(2867608)) {
            magnitude += delta;
            magnitude += FloatNumeric.c(2867620);
        } else {
            magnitude += delta;
            if (FloatNumeric.c(2867612) >= delta) {
                magnitude += FloatNumeric.c(2867616);
            }
        }
        return Float.intBitsToFloat(Float.floatToRawIntBits(magnitude) ^ (bits < 0 ? NumericConstants.intAt(2867632) : 0));
    }

    public static float truncate(float input) {
        int bits = Float.floatToRawIntBits(input);
        int exponent = bits >>> 23 & 0xFF;
        if (exponent >= 150) {
            return input;
        }
        int shift = exponent >= 127 ? exponent - 118 : 1;
        int mask = -1 >>> (shift & 0x1F);
        return Float.intBitsToFloat(bits & ~mask);
    }

    public static float remainder(float first, float second) {
        int x = Float.floatToRawIntBits(first);
        int y = Float.floatToRawIntBits(second);
        int sign = x & Integer.MIN_VALUE;
        int dividend = x & Integer.MAX_VALUE;
        int divisor = y & Integer.MAX_VALUE;
        int dividendExponent = dividend >>> 23;
        int divisorExponent = divisor >>> 23;
        if (divisor != 0 && divisor <= 2139095040 && dividendExponent != 255) {
            if (dividend <= divisor) {
                return dividend == divisor ? Float.intBitsToFloat(sign) : first;
            }
            if (dividendExponent != 0) {
                dividend = dividend & 0x7FFFFF | 0x800000;
            } else {
                dividendExponent = 1;
                while (dividend < 0x800000) {
                    dividend <<= 1;
                    --dividendExponent;
                }
            }
            if (divisorExponent != 0) {
                divisor = divisor & 0x7FFFFF | 0x800000;
            } else {
                divisorExponent = 1;
                while (divisor < 0x800000) {
                    divisor <<= 1;
                    --divisorExponent;
                }
            }
            while (dividendExponent > divisorExponent) {
                if (dividend >= divisor && (dividend -= divisor) == 0) {
                    return Float.intBitsToFloat(sign);
                }
                dividend <<= 1;
                --dividendExponent;
            }
            if (dividend >= divisor && (dividend -= divisor) == 0) {
                return Float.intBitsToFloat(sign);
            }
            while (dividend < 0x800000) {
                dividend <<= 1;
                --dividendExponent;
            }
            dividend = dividendExponent > 0 ? dividend - 0x800000 | dividendExponent << 23 : (dividend >>>= 1 - dividendExponent);
            return Float.intBitsToFloat(dividend | sign);
        }
        if (dividend > 2139095040) {
            return FloatNumeric.invalid(first);
        }
        return divisor > 2139095040 ? FloatNumeric.invalid(second) : Float.intBitsToFloat(-4194304);
    }
}

