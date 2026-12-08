package dev.slinky.module.augustus;

/**
 * Port of OpenAugustus {@code net.augustus.utils.ActionRateAccumulator}: turns a per-interval
 * rate into a per-tick whole-number action count by carrying the fractional remainder.
 */
public final class ActionRateAccumulator {
    private double accumulator;
    private final double interval;

    public ActionRateAccumulator(int interval, double start) {
        this.interval = interval;
        this.accumulator = start % (double)interval;
    }

    public boolean shouldTrigger(int n) {
        return this.accumulate(n) > 0;
    }

    public int accumulate(int n) {
        int before = (int)this.accumulator;
        this.accumulator = this.accumulator + (double)Math.max(0, n) / this.interval;
        int after = (int)this.accumulator;
        if (this.accumulator >= (double)Math.max(1, n)) {
            this.accumulator = 0.0;
        }
        return after - before;
    }
}
