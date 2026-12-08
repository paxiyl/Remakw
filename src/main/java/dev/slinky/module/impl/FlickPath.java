package dev.slinky.module.impl;

/**
 * Pure maths of one Auto Style flick, so it can be checked without the game.
 *
 * The camera travels from where it looks now (offset 0) along {@code travel * ease(s)} to the enemy, with an optional
 * excursion {@code amplitude * sin(pi * ease(s))} (the "flick" away and back). {@code ease} is smootherstep, so velocity
 * and acceleration are both zero at the start and the end. A full 360 is just {@code travel + 360}. While the flick runs
 * the enemy may move: the change of the enemy's direction since the start is blended in with the same ease, so the last
 * frame lands on where the enemy is *now* (modulo 360 degrees).
 */
public final class FlickPath {
    public final float travelYaw;
    public final float travelPitch;
    public final float amplitudeYaw;
    public final float amplitudePitch;
    public final float duration;

    public FlickPath(float travelYaw, float travelPitch, float amplitudeYaw, float amplitudePitch, float duration) {
        this.travelYaw = travelYaw;
        this.travelPitch = travelPitch;
        this.amplitudeYaw = amplitudeYaw;
        this.amplitudePitch = amplitudePitch;
        this.duration = duration;
    }

    public static float ease(float s) {
        float x = s < 0.0f ? 0.0f : (s > 1.0f ? 1.0f : s);
        return x * x * x * (x * (x * 6.0f - 15.0f) + 10.0f);
    }

    /** Total yaw rotation since the start, with the enemy having drifted by {@code driftYaw} degrees. */
    public float yaw(float s, float driftYaw) {
        float e = ease(s);
        return this.travelYaw * e + this.amplitudeYaw * (float) Math.sin(Math.PI * e) + driftYaw * e;
    }

    public float pitch(float s, float driftPitch) {
        float e = ease(s);
        return this.travelPitch * e + this.amplitudePitch * (float) Math.sin(Math.PI * e) + driftPitch * e;
    }

    /** Length of the whole movement in degrees, used to pick a duration that feels natural. */
    public static float length(float travelYaw, float travelPitch, float amplitudeYaw, float amplitudePitch) {
        return Math.abs(travelYaw) + 2.0f * Math.abs(amplitudeYaw) + Math.abs(travelPitch) + 2.0f * Math.abs(amplitudePitch);
    }

    /** Seconds for a flick of {@code degrees} at speed 1: a side flick takes about 0.3 s, a full 360 about 0.45 s. */
    public static float durationFor(float degrees, float speed) {
        float seconds = 0.14f + degrees / 1700.0f;
        seconds = Math.max(0.16f, Math.min(0.6f, seconds));
        return seconds / Math.max(0.25f, speed);
    }
}
