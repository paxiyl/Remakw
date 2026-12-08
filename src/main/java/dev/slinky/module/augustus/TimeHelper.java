package dev.slinky.module.augustus;

/** Port of OpenAugustus {@code net.augustus.utils.TimeHelper} (wall clock, millisecond resolution). */
public class TimeHelper {
    private volatile long lastTime = this.now();

    protected long now() {
        return Clock.millis();
    }

    public void setLastTime(long l) {
        this.lastTime = l;
    }

    public boolean reached(double delayMs) {
        return (double)Math.max(0L, this.now() - this.lastTime) >= delayMs;
    }

    public boolean reached(long delayMs) {
        return Math.max(0L, this.now() - this.lastTime) >= delayMs;
    }

    public void reset() {
        this.lastTime = this.now();
    }

    public long getTime() {
        return Math.max(0L, this.now() - this.lastTime);
    }
}
