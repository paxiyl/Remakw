package dev.slinky.client.rotation;

import dev.slinky.client.RecoveredMath;
import dev.slinky.client.numeric.FloatNumeric;
import dev.slinky.client.numeric.NumericConstants;
import dev.slinky.client.rotation.RotationMath;
import java.security.SecureRandom;

public strictfp final class RecoveredRandom {
    public static final RecoveredRandom SHARED = RecoveredRandom.fresh();
    private int a;
    private int b;
    private int c;
    private int d;

    public RecoveredRandom(int a, int b, int c, int d) {
        if ((a | b | c | d) == 0) {
            throw new IllegalArgumentException("zero random state");
        }
        this.a = a;
        this.b = b;
        this.c = c;
        this.d = d;
    }

    private static RecoveredRandom fresh() {
        int d;
        int c;
        int b;
        SecureRandom seed = new SecureRandom();
        int a = seed.nextInt();
        if ((a | (b = seed.nextInt()) | (c = seed.nextInt()) | (d = seed.nextInt())) == 0) {
            d = 1;
        }
        return new RecoveredRandom(a, b, c, d);
    }

    public static double now() {
        return (double)System.nanoTime() / 1.0E9;
    }

    private int next() {
        int sum = this.d + this.a;
        int rotated = Integer.rotateLeft(this.b ^ this.d, 11);
        int nextB = this.c ^ this.a ^ this.b;
        int nextA = this.a ^ this.b ^ this.d;
        int nextC = this.c ^ this.a ^ this.b << 9;
        this.a = nextA;
        this.b = nextB;
        this.c = nextC;
        this.d = rotated;
        return sum;
    }

    public float interval(float low, float high) {
        float width = high - low;
        float value = this.next() >>> 8;
        value *= 5.9604645E-8f;
        return (value *= width) + low;
    }

    public boolean chance(float threshold) {
        return threshold > this.interval(0.0f, 1.0f);
    }

    public int[] state() {
        return new int[]{this.a, this.b, this.c, this.d};
    }

    public strictfp static final class Smooth {
        private double timestamp;
        private float left;
        private float right;

        public float sample(float low, float high, double duration, double now, RecoveredRandom random) {
            if (now > this.timestamp + duration) {
                this.timestamp = now;
                if (this.left == 0.0f && this.right == 0.0f) {
                    do {
                        this.left = random.interval(0.0f, 1.0f);
                        this.right = random.interval(0.0f, 1.0f);
                    } while (0.2 > (double)RotationMath.abs(this.left - this.right));
                } else {
                    this.left = this.right;
                    do {
                        this.right = random.interval(0.0f, 1.0f);
                    } while (0.2 > (double)RotationMath.abs(this.left - this.right));
                }
            }
            double phase = (now - this.timestamp) / duration;
            double curve = (double)(this.right - this.left) * phase + (double)this.left;
            return (float)((double)(high - low) * curve + (double)low);
        }

        public boolean gate(float low, float high, double duration, double now, RecoveredRandom random) {
            float comparison = random.interval(0.0f, 1.0f);
            return this.sample(low, high, duration, now, random) > comparison;
        }
    }

    public strictfp static final class Segment {
        private double elapsed;
        private float left;
        private float right;

        public float sample(float low, float high, double duration, double delta, RecoveredRandom random) {
            this.elapsed += delta;
            if (this.elapsed > duration) {
                this.elapsed = 0.0;
                if (this.left == 0.0f && this.right == 0.0f) {
                    do {
                        this.left = Segment.draw(random, 1304864, 1304868);
                        this.right = Segment.draw(random, 1304864, 1304868);
                    } while (NumericConstants.doubleAt(1304896) > this.maskedDifference(1304880));
                } else {
                    this.left = this.right;
                    do {
                        this.right = Segment.draw(random, 1304912, 1304916);
                    } while (NumericConstants.doubleAt(1304944) > this.maskedDifference(1304928));
                }
            }
            double phase = this.elapsed / duration;
            double curve = (double)(this.right - this.left) * phase + (double)this.left;
            return (float)((double)(high - low) * curve + (double)low);
        }

        private double maskedDifference(int mask) {
            return Float.intBitsToFloat(Float.floatToRawIntBits(this.left - this.right) & NumericConstants.intAt(mask));
        }

        private static float draw(RecoveredRandom random, int upper, int scale) {
            float value = random.next() >>> 8;
            value *= NumericConstants.floatAt(scale);
            return (value *= NumericConstants.floatAt(upper)) + 0.0f;
        }
    }

    public strictfp static final class Gaussian {
        private boolean valid;
        private float cached;

        public float sample(RecoveredRandom random) {
            float y;
            float value;
            float x;
            float radius;
            if (this.valid) {
                this.valid = false;
                return this.cached;
            }
            do {
                value = (float)(random.next() >>> 8) * 5.9604645E-8f;
            } while ((radius = RecoveredMath.floatDistance(x = value + value + -1.0f, y = (value = (float)(random.next() >>> 8) * 5.9604645E-8f) + value + -1.0f)) >= 1.0f || radius == 0.0f);
            float ratio = FloatNumeric.log(radius) * -2.0f / radius;
            float factor = FloatNumeric.sqrt(ratio);
            this.cached = y * factor;
            this.valid = true;
            return x * factor;
        }
    }
}

