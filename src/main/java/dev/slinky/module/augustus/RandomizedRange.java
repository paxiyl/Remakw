package dev.slinky.module.augustus;

import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.RangeSetting;

/**
 * Port of the integer path of OpenAugustus {@code RandomizedRangeSettings} (decimal places 0, no outliers,
 * no normal distribution - the configuration PerfectHit and SmartClicking use).
 *
 * <ul>
 *   <li>a fresh value is drawn whenever the range changes (Augustus: {@code onChange -> nextValue()});
 *       here the change is detected by {@link #sync()} because Slinky settings have no change callback;</li>
 *   <li>with {@code NotInARow} on, a draw equal to the previous one is redrawn up to 30 times
 *       (only when the min and max differ after truncation);</li>
 *   <li>{@link #nextInt(boolean)} with {@code clamp} clamps min/max into the slider bounds first.</li>
 * </ul>
 */
public final class RandomizedRange {
    private final RangeSetting range;
    private final BooleanSetting notInARow;
    private int lastIntValue = 0;
    private double lastDoubleValue = 0.0;
    private double seenLower = Double.NaN;
    private double seenUpper = Double.NaN;

    /** @param notInARow the "not in a row" toggle, or {@code null} for a range built {@code withoutNotInARow()} */
    public RandomizedRange(RangeSetting range, BooleanSetting notInARow) {
        this.range = range;
        this.notInARow = notInARow;
    }

    private double lower(boolean clamp) {
        double v = ((RangeSetting.Value)this.range.get()).lower;
        return clamp ? Math.max(this.range.minimum(), Math.min(this.range.maximum(), v)) : v;
    }

    private double upper(boolean clamp) {
        double v = ((RangeSetting.Value)this.range.get()).upper;
        return clamp ? Math.max(this.range.minimum(), Math.min(this.range.maximum(), v)) : v;
    }

    /** Re-draws once when the configured range differs from the one the last value was drawn from. */
    public void sync() {
        double lo = this.lower(false);
        double hi = this.upper(false);
        if (Double.compare(lo, this.seenLower) != 0 || Double.compare(hi, this.seenUpper) != 0) {
            this.seenLower = lo;
            this.seenUpper = hi;
            this.nextValue();
        }
    }

    public int getLastIntValue() {
        return this.lastIntValue;
    }

    public double getMinValue() {
        return this.lower(false);
    }

    public double getMaxValue() {
        return this.upper(false);
    }

    private int sampleRawInt(boolean secure, boolean clamp) {
        int min = (int)this.lower(clamp);
        int max = (int)this.upper(clamp);
        return secure ? Rand.source.nextSecureInt(min, max) : Rand.source.nextInt(min, max);
    }

    private int sampleAvoidingRepeat(int previous, boolean secure, boolean clamp) {
        int value = this.sampleRawInt(secure, clamp);
        boolean avoid = this.notInARow != null && this.notInARow.isEnabled() && (int)this.lower(clamp) != (int)this.upper(clamp) && value == previous;
        for (int i = 0; i < 30 && avoid && value == previous; ++i) {
            value = this.sampleRawInt(secure, clamp);
        }
        return value;
    }

    public int nextInt(boolean clamp) {
        int value = this.sampleAvoidingRepeat(this.lastIntValue, false, clamp);
        this.lastIntValue = value;
        return value;
    }

    public int nextInt() {
        return this.nextInt(false);
    }

    public int nextSecureInt() {
        int value = this.sampleAvoidingRepeat(this.lastIntValue, true, false);
        this.lastIntValue = value;
        return value;
    }

    public double nextValue() {
        return this.nextInt();
    }

    public double nextSecureValue() {
        return this.nextSecureInt();
    }

    private double sampleRawDouble() {
        double min = this.lower(false);
        double max = this.upper(false);
        if (min == max) {
            return min;
        }
        if (min > max) {
            double swap = min;
            min = max;
            max = swap;
        }
        return min + (max - min) * Rand.source.nextDouble();
    }

    /**
     * Decimal path ({@code decimalPlaces > 0}): uniform value in {@code [min, max]}; with NotInARow on, a draw
     * equal to the previous one is redrawn up to 30 times (Augustus {@code sampleDoubleAvoidingRepeat}).
     */
    public double nextDecimal() {
        double previous = this.lastDoubleValue;
        double value = this.sampleRawDouble();
        boolean avoid = this.notInARow != null && this.notInARow.isEnabled() && this.lower(false) != this.upper(false) && value == previous;
        for (int i = 0; i < 30 && avoid && value == previous; ++i) {
            value = this.sampleRawDouble();
        }
        this.lastDoubleValue = value;
        return value;
    }

    public double getLastDecimal() {
        return this.lastDoubleValue;
    }
}
