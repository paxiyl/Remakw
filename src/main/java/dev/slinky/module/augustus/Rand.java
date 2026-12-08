package dev.slinky.module.augustus;

import java.security.SecureRandom;
import java.util.concurrent.ThreadLocalRandom;

/**
 * Random source of the ported Augustus modules. Mirrors OpenAugustus {@code DefaultRandomGenerator}
 * ({@code nextInt}, {@code nextSecureInt}) and the {@code Math.random()} calls inside the modules.
 * The source can be replaced so that unit checks can drive the modules deterministically.
 */
public final class Rand {
    public interface Source {
        int nextInt(int min, int max);

        int nextSecureInt(int min, int max);

        double nextDouble();
    }

    private static final SecureRandom SECURE = new SecureRandom();

    public static volatile Source source = new Source(){

        @Override
        public int nextInt(int min, int max) {
            if (max == Integer.MAX_VALUE) {
                --max;
            }
            if (min == Integer.MAX_VALUE) {
                --min;
            }
            if (min == max) {
                return min;
            }
            if (min > max) {
                int swap = min;
                min = max;
                max = swap;
            }
            return ThreadLocalRandom.current().nextInt(min, max + 1);
        }

        @Override
        public int nextSecureInt(int min, int max) {
            if (min == max) {
                return min;
            }
            if (min > max) {
                int swap = min;
                min = max;
                max = swap;
            }
            return min + SECURE.nextInt(max - min + 1);
        }

        @Override
        public double nextDouble() {
            return Math.random();
        }
    };

    private Rand() {
    }
}
