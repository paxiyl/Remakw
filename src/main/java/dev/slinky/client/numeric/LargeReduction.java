package dev.slinky.client.numeric;

import dev.slinky.client.RecoveredMath;
import dev.slinky.client.numeric.DoubleNumeric;
import dev.slinky.client.numeric.NumericConstants;

public strictfp final class LargeReduction {
    private LargeReduction() {
    }

    private static double c(int address) {
        return NumericConstants.doubleAt(address);
    }

    private static double digit(int index) {
        return NumericConstants.intAt(2872376 + 4 * index);
    }

    private static double convolution(double[] input, double[] table, int lastInput, int index) {
        double sum = 0.0;
        for (int j = 0; j <= lastInput; ++j) {
            sum += input[j] * table[lastInput + index - j];
        }
        return sum;
    }

    private static double signed(double value, int complement) {
        return complement != 0 ? Double.longBitsToDouble(Double.doubleToRawLongBits(value) ^ NumericConstants.longAt(2863200)) : value;
    }

    public static int reduce(double[] input, double[] output, int exponent, int count, int precision) {
        int i;
        double residual;
        int i2;
        int initial = NumericConstants.intAt(2872360 + 4 * precision);
        int lastInput = count - 1;
        int tableStart = Math.max(0, (short)(exponent - 3) / 24);
        int chunkExponent = exponent - 24 * (tableStart + 1);
        double[] table = new double[20];
        double[] products = new double[20];
        double[] weighted = new double[20];
        int[] chunks = new int[20];
        double tiny = LargeReduction.c(0x2BB020);
        double radix = LargeReduction.c(2863144);
        double negativeRadix = LargeReduction.c(2863152);
        double one = LargeReduction.c(2863184);
        double half = LargeReduction.c(2863176);
        for (i2 = 0; i2 <= lastInput + initial; ++i2) {
            int index = tableStart - lastInput + i2;
            table[i2] = index < 0 ? 0.0 : LargeReduction.digit(index);
        }
        for (i2 = 0; i2 <= initial; ++i2) {
            products[i2] = LargeReduction.convolution(input, table, lastInput, i2);
        }
        int last = initial;
        int quadrant = 0;
        int complement = 0;
        while (true) {
            residual = products[last];
            int i3 = 0;
            for (int j = last; j > 0; --j) {
                double carry = RecoveredMath.truncateInt(residual * tiny);
                chunks[i3] = RecoveredMath.truncateInt(carry * negativeRadix + residual);
                residual = products[j - 1] + carry;
                ++i3;
            }
            residual = DoubleNumeric.scale(residual, chunkExponent);
            double cycles = DoubleNumeric.floor(residual * LargeReduction.c(2863160));
            residual = cycles * LargeReduction.c(2863168) + residual;
            quadrant = RecoveredMath.truncateInt(residual);
            residual -= (double)quadrant;
            complement = 0;
            if (chunkExponent > 0) {
                int high = chunks[last - 1] >> 24 - chunkExponent;
                quadrant += high;
                chunks[last - 1] = chunks[last - 1] - (high << 24 - chunkExponent);
                complement = chunks[last - 1] >> 23 - chunkExponent;
            } else if (chunkExponent == 0) {
                complement = chunks[last - 1] >> 23;
            } else if (!(residual < half)) {
                complement = 2;
            }
            if (complement > 0) {
                ++quadrant;
                boolean carry = false;
                for (int ix = 0; ix < last; ++ix) {
                    int chunk = chunks[ix];
                    if (carry) {
                        chunks[ix] = 0xFFFFFF - chunk;
                        continue;
                    }
                    if (chunk == 0) continue;
                    carry = true;
                    chunks[ix] = 0x1000000 - chunk;
                }
                if (chunkExponent == 1) {
                    chunks[last - 1] = chunks[last - 1] & 0x7FFFFF;
                } else if (chunkExponent == 2) {
                    chunks[last - 1] = chunks[last - 1] & 0x3FFFFF;
                }
                if (complement == 2) {
                    residual = one - residual;
                    if (carry) {
                        residual -= DoubleNumeric.scale(one, chunkExponent);
                    }
                }
            }
            if (residual != 0.0) break;
            int nonzero = 0;
            for (int ixx = last - 1; ixx >= initial; --ixx) {
                nonzero |= chunks[ixx];
            }
            if (nonzero != 0) break;
            int additional = 1;
            while (chunks[initial - additional] == 0) {
                ++additional;
            }
            for (int ixx = last + 1; ixx <= last + additional; ++ixx) {
                table[lastInput + ixx] = LargeReduction.digit(tableStart + ixx);
                products[ixx] = LargeReduction.convolution(input, table, lastInput, ixx);
            }
            last += additional;
        }
        if (residual == 0.0) {
            --last;
            chunkExponent -= 24;
            while (chunks[last] == 0) {
                --last;
                chunkExponent -= 24;
            }
        } else if (!((residual = DoubleNumeric.scale(residual, -chunkExponent)) < radix)) {
            double carry = RecoveredMath.truncateInt(residual * tiny);
            chunks[last] = RecoveredMath.truncateInt(carry * negativeRadix + residual);
            chunkExponent += 24;
            chunks[++last] = RecoveredMath.truncateInt(carry);
        } else {
            chunks[last] = RecoveredMath.truncateInt(residual);
        }
        double factor = DoubleNumeric.scale(one, chunkExponent);
        for (i = last; i >= 0; --i) {
            products[i] = factor * (double)chunks[i];
            factor *= tiny;
        }
        for (i = last; i >= 0; --i) {
            double sum = 0.0;
            for (int k = 0; k <= initial && k <= last - i; ++k) {
                sum += LargeReduction.c(2875136 + 8 * k) * products[i + k];
            }
            weighted[last - i] = sum;
        }
        if (precision < 3) {
            double sum = 0.0;
            for (int i4 = last; i4 >= 0; --i4) {
                sum += weighted[i4];
            }
            output[0] = LargeReduction.signed(sum, complement);
            if (precision == 1 || precision == 2) {
                double tail = weighted[0] - sum;
                for (int i5 = 1; i5 <= last; ++i5) {
                    tail += weighted[i5];
                }
                output[1] = LargeReduction.signed(tail, complement);
            }
        } else if (precision == 3) {
            for (int pass = 0; pass < 2; ++pass) {
                for (int i6 = last; i6 > pass; --i6) {
                    double sum = weighted[i6 - 1] + weighted[i6];
                    int n = i6;
                    weighted[n] = weighted[n] + (weighted[i6 - 1] - sum);
                    weighted[i6 - 1] = sum;
                }
            }
            double tail = 0.0;
            for (int i7 = last; i7 >= 2; --i7) {
                tail += weighted[i7];
            }
            output[0] = LargeReduction.signed(weighted[0], complement);
            output[1] = LargeReduction.signed(weighted[1], complement);
            output[2] = LargeReduction.signed(tail, complement);
        }
        return quadrant & 7;
    }
}

