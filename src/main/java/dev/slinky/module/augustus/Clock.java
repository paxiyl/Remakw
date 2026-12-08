package dev.slinky.module.augustus;

import java.util.function.LongSupplier;

/** Wall clock of the ported Augustus modules ({@code System.currentTimeMillis()}); replaceable for headless checks. */
public final class Clock {
    public static volatile LongSupplier source = System::currentTimeMillis;

    private Clock() {
    }

    public static long millis() {
        return source.getAsLong();
    }
}
