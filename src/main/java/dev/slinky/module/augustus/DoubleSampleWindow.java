package dev.slinky.module.augustus;

import java.util.ArrayList;

/**
 * Port of the parts of OpenAugustus {@code DoubleSampleWindow} / {@code StatisticalSampleBuffer}
 * that PerfectHit and SmartClicking use: a bounded FIFO of samples with sum and mean.
 * (The two Augustus classes implement these methods identically.)
 */
public final class DoubleSampleWindow {
    public final int maxSize;
    private final ArrayList<Double> samples;

    public DoubleSampleWindow(int maxSize) {
        this.maxSize = maxSize;
        this.samples = new ArrayList<Double>(maxSize);
    }

    public void add(double d) {
        this.samples.add(d);
        if (this.samples.size() > this.maxSize) {
            this.samples.remove(0);
        }
    }

    public double sum() {
        double d = 0.0;
        for (double d2 : this.samples) {
            d += d2;
        }
        return d;
    }

    /** Like Augustus: {@code sum / size}, NaN for an empty window. */
    public double mean() {
        return this.sum() / (double)this.samples.size();
    }

    public int size() {
        return this.samples.size();
    }

    public boolean isFull() {
        return this.samples.size() == this.maxSize;
    }

    public void clear() {
        this.samples.clear();
    }
}
