package dev.slinky.client.numeric;

import dev.slinky.client.RecoveredMath;
import dev.slinky.client.numeric.DoubleNumeric;
import dev.slinky.client.numeric.LargeReduction;
import dev.slinky.client.numeric.NumericConstants;

public strictfp final class DoubleTrigonometry {
    private DoubleTrigonometry() {
    }

    private static double c(int address) {
        return NumericConstants.doubleAt(address);
    }

    private static int exponent(double value) {
        return (int)(Double.doubleToRawLongBits(value) >>> 52 & 0x7FFL);
    }

    private static double negate(double value, int address) {
        return Double.longBitsToDouble(Double.doubleToRawLongBits(value) ^ NumericConstants.longAt(address));
    }

    private static void direct(double value, double[] output, int head, int tail) {
        double first = value + DoubleTrigonometry.c(head);
        double correction = DoubleTrigonometry.c(tail);
        output[0] = first + correction;
        output[1] = first - output[0] + correction;
    }

    public static int reduce(double value, double[] output) {
        boolean secondStage;
        long bits = Double.doubleToRawLongBits(value);
        int high = (int)(bits >>> 32) & Integer.MAX_VALUE;
        boolean negative = bits < 0L;
        boolean nearbyCancellation = false;
        if (high <= 1074752122) {
            if (((int)(bits >>> 32) & 0xFFFFF) != 598523) {
                if (high <= 1073928572) {
                    DoubleTrigonometry.direct(value, output, negative ? 2864800 : 2864616, negative ? 2864624 : 2864792);
                    return negative ? -1 : 1;
                }
                DoubleTrigonometry.direct(value, output, negative ? 2864776 : 2864760, negative ? 2864784 : 2864768);
                return negative ? -2 : 2;
            }
        } else if (high < 1075594812) {
            if (high < 1075183037) {
                if (high != 1074977148) {
                    DoubleTrigonometry.direct(value, output, negative ? 2864744 : 2864728, negative ? 2864752 : 2864736);
                    return negative ? -3 : 3;
                }
            } else if (high != 1075388923) {
                DoubleTrigonometry.direct(value, output, negative ? 2864712 : 2864696, negative ? 2864720 : 2864704);
                return negative ? -4 : 4;
            }
            nearbyCancellation = true;
        } else if (high >= 1094263291) {
            if (high >= 0x7FF00000) {
                output[0] = DoubleNumeric.invalid(value);
                output[1] = output[0];
                return 0;
            }
            double normalized = Double.longBitsToDouble(bits & 0xFFFFFFFFFFFFFL | 0x4160000000000000L);
            double[] chunks = new double[]{RecoveredMath.truncateInt(normalized), 0.0, 0.0};
            double fraction = (normalized - chunks[0]) * DoubleTrigonometry.c(2864560);
            chunks[1] = RecoveredMath.truncateInt(fraction);
            chunks[2] = (fraction - chunks[1]) * DoubleTrigonometry.c(2864560);
            int count = 3;
            while (chunks[count - 1] == 0.0) {
                --count;
            }
            double[] residual = new double[2];
            int quadrant = LargeReduction.reduce(chunks, residual, (high >>> 20) - 1046, count, 1);
            if (negative) {
                output[0] = DoubleTrigonometry.negate(residual[0], 2864576);
                output[1] = DoubleTrigonometry.negate(residual[1], 2864584);
                return -quadrant;
            }
            output[0] = residual[0];
            output[1] = residual[1];
            return quadrant;
        }
        double multiple = DoubleTrigonometry.c(2864592) * value;
        multiple += DoubleTrigonometry.c(2864600);
        int quadrant = RecoveredMath.truncateInt(multiple += DoubleTrigonometry.c(2864608));
        double remainder = DoubleTrigonometry.c(2864616) * multiple + value;
        double tail = DoubleTrigonometry.c(2864624) * multiple;
        double first = remainder - tail;
        boolean adjust = false;
        if (DoubleTrigonometry.c(2864632) > first) {
            --quadrant;
            multiple += DoubleTrigonometry.c(2864656);
            adjust = true;
        } else if (first > DoubleTrigonometry.c(2864640)) {
            ++quadrant;
            multiple += DoubleTrigonometry.c(2864648);
            adjust = true;
        }
        if (adjust) {
            remainder = value + DoubleTrigonometry.c(2864616) * multiple;
            tail = DoubleTrigonometry.c(2864624) * multiple;
        }
        output[0] = remainder - tail;
        int inputExponent = high >>> 20;
        secondStage = nearbyCancellation ? DoubleTrigonometry.exponent(output[0]) < 1009 : (inputExponent - DoubleTrigonometry.exponent(output[0]) > 16);
        if (secondStage) {
            double second = DoubleTrigonometry.c(2864664) * multiple;
            double reduced = remainder - second;
            tail = DoubleTrigonometry.c(2864672) * multiple - (remainder - reduced - second);
            output[0] = reduced - tail;
            boolean thirdStage = nearbyCancellation ? (Double.doubleToRawLongBits(output[0]) >>> 56 & 0x7FL) <= 60L : inputExponent - DoubleTrigonometry.exponent(output[0]) >= 50;
            remainder = reduced;
            if (thirdStage) {
                double third = DoubleTrigonometry.c(2864680) * multiple;
                double reducedThird = reduced - third;
                tail = multiple * DoubleTrigonometry.c(2864688) - (reduced - reducedThird - third);
                remainder = reducedThird;
                output[0] = reducedThird - tail;
            }
        }
        output[1] = remainder - output[0] - tail;
        return quadrant;
    }

    private static double sineKernel(double x, double y) {
        double z = x * x;
        double cube = z * z;
        double polynomial = DoubleTrigonometry.c(2866896) * z + DoubleTrigonometry.c(2866904);
        double low = DoubleTrigonometry.c(2866912) * z + DoubleTrigonometry.c(2866928);
        double high = polynomial * z + DoubleTrigonometry.c(2866936);
        cube *= z;
        double sum = high + (cube *= low);
        double xz = x * z;
        double correction = DoubleTrigonometry.c(2866864) * y;
        correction -= (sum *= xz);
        correction *= z;
        xz *= DoubleTrigonometry.c(2866944);
        return x - (xz += (correction -= y));
    }

    private static double cosineKernel(double x, double tail) {
        double z = x * x;
        double fourth = z * z;
        double pLow = DoubleTrigonometry.c(2866800) * z;
        double pHigh = DoubleTrigonometry.c(2866808) * z;
        double lower = DoubleTrigonometry.c(2866816) + pLow;
        double upper = DoubleTrigonometry.c(2866840) - pHigh;
        lower = lower * z + DoubleTrigonometry.c(2866848);
        upper = upper * z + DoubleTrigonometry.c(2866856);
        fourth *= fourth;
        double lowProduct = z * lower;
        double highProduct = fourth * upper;
        double polynomial = highProduct + lowProduct;
        double halfZ = DoubleTrigonometry.c(2866864) * z;
        double one = DoubleTrigonometry.c(2866872);
        double head = one - halfZ;
        double correction = one - head - halfZ;
        polynomial *= z;
        polynomial -= (x *= tail);
        return (polynomial += correction) + head;
    }

    public static double sine(double value) {
        int high = (int)(Double.doubleToRawLongBits(value) >>> 32) & Integer.MAX_VALUE;
        if (high <= 1072243195) {
            if (high < 1045430272) {
                return value;
            }
            double z = value * value;
            double cube = z * z * z;
            double low = z * DoubleTrigonometry.c(2866960) + DoubleTrigonometry.c(2866976);
            double highTerm = z * DoubleTrigonometry.c(2866968) + DoubleTrigonometry.c(2866984);
            double lowTerm = cube * low;
            double upper = z * highTerm;
            double sum = upper + DoubleTrigonometry.c(2866992);
            sum += lowTerm;
            double xz = value * z;
            sum *= z;
            sum += DoubleTrigonometry.c(2867000);
            return value + (sum *= xz);
        }
        if (high > 0x7FEFFFFF) {
            return DoubleNumeric.invalid(value);
        }
        double[] residual = new double[2];
        int quadrant = DoubleTrigonometry.reduce(value, residual) & 3;
        if ((quadrant & 1) == 0) {
            double result = DoubleTrigonometry.sineKernel(residual[0], residual[1]);
            return quadrant == 2 ? DoubleTrigonometry.negate(result, 2866880) : result;
        }
        double result = DoubleTrigonometry.cosineKernel(residual[0], residual[1]);
        return quadrant == 3 ? DoubleTrigonometry.negate(result, 2866880) : result;
    }
}

