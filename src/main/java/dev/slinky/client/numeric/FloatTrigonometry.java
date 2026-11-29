package dev.slinky.client.numeric;

import dev.slinky.client.RecoveredMath;
import dev.slinky.client.numeric.FloatNumeric;
import dev.slinky.client.numeric.LargeReduction;
import dev.slinky.client.numeric.NumericConstants;

public strictfp final class FloatTrigonometry {
    private FloatTrigonometry() {
    }

    private static double c(int address) {
        return NumericConstants.doubleAt(address);
    }

    private static float sign(float value, int address) {
        return Float.intBitsToFloat(Float.floatToRawIntBits(value) ^ NumericConstants.intAt(address));
    }

    private static float sineKernel(double x, int coefficients, int sign, boolean negative) {
        double z = x * x;
        double squared = z * z;
        double signedX = negative ? Double.longBitsToDouble(Double.doubleToRawLongBits(x) ^ NumericConstants.longAt(sign)) : x;
        double cube = negative ? signedX * z : z * x;
        double low = z * FloatTrigonometry.c(coefficients) + FloatTrigonometry.c(coefficients + 16);
        double high = z * FloatTrigonometry.c(coefficients + 8) + FloatTrigonometry.c(coefficients + 24);
        double lowTerm = squared * cube * low;
        double highTerm = cube * high;
        highTerm = negative ? highTerm - x : highTerm + x;
        return (float)(highTerm + lowTerm);
    }

    private static float cosineKernel(double x, int coefficients, int sign, boolean negative) {
        double z = x * x;
        double fourth = z * z;
        double first = FloatTrigonometry.c(coefficients) * z + FloatTrigonometry.c(coefficients + 8);
        double second = FloatTrigonometry.c(coefficients + 16) * z + FloatTrigonometry.c(coefficients + 24);
        double sixth = z * fourth;
        double fourthTerm = fourth * FloatTrigonometry.c(coefficients + 32) + second;
        double sixthTerm = sixth * first;
        float value = (float)(sixthTerm + fourthTerm);
        return negative ? FloatTrigonometry.sign(value, sign) : value;
    }

    public static int reduce(float input, double[] output) {
        int bits = Float.floatToRawIntBits(input);
        int absolute = bits & Integer.MAX_VALUE;
        if (absolute <= 1305022426) {
            double remainder;
            double x = input;
            double multiple = FloatTrigonometry.c(2864832) * x;
            multiple += FloatTrigonometry.c(2864840);
            int quadrant = RecoveredMath.truncateInt(multiple += FloatTrigonometry.c(2864848));
            double first = FloatTrigonometry.c(2864856) * multiple + x;
            output[0] = remainder = FloatTrigonometry.c(2864864) * multiple + first;
            if (FloatTrigonometry.c(2864872) > remainder) {
                multiple += FloatTrigonometry.c(2864896);
                --quadrant;
            } else {
                if (!(remainder > FloatTrigonometry.c(2864880))) {
                    return quadrant;
                }
                multiple += FloatTrigonometry.c(2864888);
                ++quadrant;
            }
            double correction = FloatTrigonometry.c(2864856) * multiple;
            output[0] = (multiple *= FloatTrigonometry.c(2864864)) + (x += correction);
            return quadrant;
        }
        if (absolute > 0x7F7FFFFF) {
            output[0] = FloatNumeric.invalid(input);
            return 0;
        }
        int exponent = (absolute >>> 23) - 150;
        int scaledBits = absolute - (exponent << 23);
        double[] reduced = new double[1];
        int quadrant = LargeReduction.reduce(new double[]{Float.intBitsToFloat(scaledBits)}, reduced, exponent, 1, 0);
        if (bits < 0) {
            output[0] = Double.longBitsToDouble(Double.doubleToRawLongBits(reduced[0]) ^ NumericConstants.longAt(2864816));
            quadrant = -quadrant;
        } else {
            output[0] = reduced[0];
        }
        return quadrant;
    }

    public static float sine(float input) {
        int bits = Float.floatToRawIntBits(input);
        int absolute = bits & Integer.MAX_VALUE;
        boolean negative = bits < 0;
        double x = input;
        if (absolute <= 1061752794) {
            return absolute < 964689920 ? input : FloatTrigonometry.sineKernel(x, 2867120, 2867104, false);
        }
        if (absolute < 1081824210) {
            if (absolute >= 1075235812) {
                return FloatTrigonometry.sineKernel(x += FloatTrigonometry.c(negative ? 2867184 : 2867192), 2867120, 2867104, true);
            }
            return FloatTrigonometry.cosineKernel(x += FloatTrigonometry.c(negative ? 2867200 : 2867208), 2867040, 2867088, negative);
        }
        if (absolute < 1088565718) {
            if (absolute >= 1085271520) {
                return FloatTrigonometry.sineKernel(x += FloatTrigonometry.c(negative ? 2867152 : 2867160), 2867120, 2867104, false);
            }
            return FloatTrigonometry.cosineKernel(x += FloatTrigonometry.c(negative ? 2867168 : 2867176), 2867040, 2867088, !negative);
        }
        if (absolute > 0x7F7FFFFF) {
            return FloatNumeric.invalid(input);
        }
        double[] remainder = new double[1];
        int quadrant = FloatTrigonometry.reduce(input, remainder) & 3;
        x = remainder[0];
        if (quadrant == 0) {
            return FloatTrigonometry.sineKernel(x, 2867120, 2867104, false);
        }
        if (quadrant == 1) {
            return FloatTrigonometry.cosineKernel(x, 2867040, 2867088, false);
        }
        return quadrant == 2 ? FloatTrigonometry.sineKernel(x, 2867120, 2867104, true) : FloatTrigonometry.cosineKernel(x, 2867040, 2867088, true);
    }

    public static float cosine(float input) {
        int bits = Float.floatToRawIntBits(input);
        int absolute = bits & Integer.MAX_VALUE;
        boolean negative = bits < 0;
        double x = input;
        if (absolute <= 1061752794) {
            return absolute < 964689920 ? NumericConstants.floatAt(2870084) : FloatTrigonometry.cosineKernel(x, 2869952, 2870000, false);
        }
        if (absolute < 1081824210) {
            if (absolute > 1075235811) {
                return FloatTrigonometry.cosineKernel(x += FloatTrigonometry.c(negative ? 2870064 : 2870072), 2869952, 2870000, true);
            }
            x = negative ? x + FloatTrigonometry.c(2870056) : FloatTrigonometry.c(2870056) - x;
            return FloatTrigonometry.sineKernel(x, 2869920, 2870016, false);
        }
        if (absolute < 1088565718) {
            if (absolute > 1085271519) {
                return FloatTrigonometry.cosineKernel(x += FloatTrigonometry.c(negative ? 2870040 : 2870048), 2869952, 2870000, false);
            }
            x = negative ? FloatTrigonometry.c(2870032) - x : x + FloatTrigonometry.c(2870032);
            return FloatTrigonometry.sineKernel(x, 2869920, 2870016, false);
        }
        if (absolute > 0x7F7FFFFF) {
            return FloatNumeric.invalid(input);
        }
        double[] remainder = new double[1];
        int quadrant = FloatTrigonometry.reduce(input, remainder) & 3;
        x = remainder[0];
        if (quadrant == 0) {
            return FloatTrigonometry.cosineKernel(x, 2869952, 2870000, false);
        }
        if (quadrant == 1) {
            return FloatTrigonometry.sineKernel(x, 2869920, 2870016, true);
        }
        return quadrant == 2 ? FloatTrigonometry.cosineKernel(x, 2869952, 2870000, true) : FloatTrigonometry.sineKernel(x, 2869920, 2870016, false);
    }
}

