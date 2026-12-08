package dev.slinky.module.augustus;

/** Port of OpenAugustus {@code net.augustus.utils.TickCounter}. */
public final class TickCounter {
    private int ticks = 0;

    public void reset() {
        this.ticks = 0;
    }

    public boolean hasReached(double d) {
        return this.ticks >= (int)d;
    }

    public boolean hasReached(int n) {
        return this.ticks >= n;
    }

    public void increment() {
        ++this.ticks;
    }

    public long getTicks() {
        return this.ticks;
    }
}
