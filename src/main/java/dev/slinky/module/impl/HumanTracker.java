package dev.slinky.module.impl;

import dev.slinky.client.rotation.AimNoise;
import dev.slinky.client.rotation.RecoveredRandom;

/**
 * Aim that moves like a hand on a mouse instead of like a controller.
 *
 * What a human does and what is modelled here:
 * <ul>
 * <li>Perception delay: the target is seen about 0.08 to 0.16 s late (slowly varying), so a moving target is always
 *     chased from behind, with a partial lead on its speed.</li>
 * <li>Intermittent control: the hand does not follow continuously, it makes submovements. Each one is a minimum-jerk
 *     move (bell shaped speed) whose length covers about 90 % of the remaining error and whose end point is off by
 *     noise proportional to the distance; after a short pause (60 to 140 ms) a corrective submovement follows.</li>
 * <li>Fitts' law: a submovement takes {@code 0.11 s + 0.0045 s per degree}, longer moves take longer. The constants
 *     come from 151 camera movements measured in a 3 minute 1.8 PvP clip (median 6 degrees in 0.13 s, speed peaking
 *     in the middle of the movement, about 4.2 ms per degree).</li>
 * <li>Vertical aim is worse than horizontal: more end point noise, less gain.</li>
 * <li>Slow drift and a fast tremor of a few hundredths of a degree ride on top, and now and then attention lapses for
 *     a fraction of a second.</li>
 * </ul>
 * The result is the change of the camera angles for this frame: {yaw, pitch}.
 */
public final class HumanTracker {
    private static final int HISTORY = 96;

    private final RecoveredRandom random;
    private final RecoveredRandom.Gaussian gauss = new RecoveredRandom.Gaussian();
    private final float[] times = new float[HISTORY];
    private final float[] yaws = new float[HISTORY];
    private final float[] pitches = new float[HISTORY];
    private int count;
    private int head;
    private float clock;

    private boolean moving;
    private float moveTime;
    private float moveLength;
    private float planYaw;
    private float planPitch;
    private float emittedFraction;
    private float holdUntil;
    private float acquiredAt;
    private float lapseUntil;
    private float tremorYaw;
    private float tremorPitch;
    private float phase;
    private float lastVelYaw;
    private float lastVelPitch;

    /** A hand cannot turn the view faster than this or change its speed faster than this: no frame ever shows a teleport. */
    private static final float MAX_SPEED = 950.0f;
    private static final float MAX_ACCEL = 55000.0f;
    private static final float VELOCITY_WINDOW = 0.07f;
    private static final float PURSUIT_GAIN = 0.95f;

    public HumanTracker(RecoveredRandom random) {
        this.random = random;
        this.phase = random.interval(0.0f, 6.2831855f);
    }

    public void reset() {
        this.count = 0;
        this.head = 0;
        this.moving = false;
        this.holdUntil = 0.0f;
        this.lapseUntil = 0.0f;
        this.tremorYaw = 0.0f;
        this.tremorPitch = 0.0f;
        this.lastVelYaw = 0.0f;
        this.lastVelPitch = 0.0f;
    }

    public boolean moving() {
        return this.moving;
    }

    private static float wrap(float angle) {
        float a = angle % 360.0f;
        if (a >= 180.0f) {
            a -= 360.0f;
        } else if (a < -180.0f) {
            a += 360.0f;
        }
        return a;
    }

    private static float ease(float s) {
        float x = s < 0.0f ? 0.0f : (s > 1.0f ? 1.0f : s);
        return x * x * x * (x * (x * 6.0f - 15.0f) + 10.0f);
    }

    private void push(float yaw, float pitch) {
        // keep yaw continuous (unwrapped) so interpolation never crosses the 180 degree seam
        if (this.count > 0) {
            int last = (this.head + HISTORY - 1) % HISTORY;
            yaw = this.yaws[last] + wrap(yaw - this.yaws[last]);
        }
        this.times[this.head] = this.clock;
        this.yaws[this.head] = yaw;
        this.pitches[this.head] = pitch;
        this.head = (this.head + 1) % HISTORY;
        this.count = Math.min(HISTORY, this.count + 1);
    }

    /** Target as it was {@code delay} seconds ago: {yaw (unwrapped), pitch}. */
    private float[] seen(float delay) {
        float when = this.clock - delay;
        int newest = (this.head + HISTORY - 1) % HISTORY;
        int previous = newest;
        for (int k = 0; k < this.count; k++) {
            int i = (this.head + HISTORY - 1 - k) % HISTORY;
            if (this.times[i] <= when) {
                int next = (i + 1) % HISTORY;
                if (k == 0) {
                    return new float[]{this.yaws[i], this.pitches[i]};
                }
                float span = this.times[next] - this.times[i];
                float f = span <= 1.0e-6f ? 1.0f : (when - this.times[i]) / span;
                return new float[]{this.yaws[i] + (this.yaws[next] - this.yaws[i]) * f, this.pitches[i] + (this.pitches[next] - this.pitches[i]) * f};
            }
            previous = i;
        }
        return new float[]{this.yaws[previous], this.pitches[previous]}; // history is shorter than the delay: oldest known
    }

    /**
     * @param speed     how fast the hand is: 1 is a quick player, 0.4 slow, 2 very fast
     * @param pitchGain how much of the vertical error is corrected (horizontal is 1)
     * @param noise     scale of the end point noise, drift and tremor: 0 is a machine, 1 a human, 1.5 a tired human
     */
    public float[] step(float curYaw, float curPitch, float targetYaw, float targetPitch, float dt, float speed, float pitchGain, float noise) {
        dt = Math.max(0.0f, Math.min(dt, 0.05f));
        this.clock += dt;
        float quick = Math.max(0.3f, speed);
        if (this.count == 0) {
            // the target has just come into view: noticing it takes a moment
            this.holdUntil = this.clock + this.random.interval(0.08f, 0.17f) / (0.6f + 0.4f * quick);
            this.acquiredAt = this.holdUntil;
        }
        this.push(targetYaw, targetPitch);

        // perception delay, slowly changing
        // Noticing a target takes 0.08 to 0.17 s (above), but once it is being followed the eyes and the hand work on a
        // prediction: the lag of a tracked target is about 40 to 90 ms, not the full reaction time.
        float latency = Math.max(0.04f, Math.min(0.09f, 0.062f + AimNoise.sample(this.clock * 0.35f + this.phase) * 0.2f)) / (0.6f + 0.4f * quick);
        float[] seen = this.seen(latency);
        float[] seenBefore = this.seen(latency + VELOCITY_WINDOW);
        float velYaw = (seen[0] - seenBefore[0]) / VELOCITY_WINDOW;   // target angular velocity as perceived, degrees per second
        float velPitch = (seen[1] - seenBefore[1]) / VELOCITY_WINDOW;
        float targetSpeed = (float) Math.hypot(velYaw, velPitch);

        float errYaw = wrap(seen[0] - curYaw);
        float errPitch = seen[1] - curPitch;

        float outYaw = 0.0f;
        float outPitch = 0.0f;
        if (this.moving) {
            this.moveTime += dt;
            float progress = Math.min(1.0f, this.moveTime / this.moveLength);
            float fraction = ease(progress);
            outYaw = this.planYaw * (fraction - this.emittedFraction);
            outPitch = this.planPitch * (fraction - this.emittedFraction);
            this.emittedFraction = fraction;
            if (progress >= 1.0f) {
                this.moving = false;
                this.holdUntil = this.clock + this.random.interval(0.04f, 0.10f) / quick / (1.0f + targetSpeed / 45.0f);   // a moving target gives the hand no time to rest
            }
        } else if (this.clock >= this.holdUntil && this.clock >= this.lapseUntil) {
            float distance = (float) Math.hypot(errYaw, errPitch * pitchGain);
            if (distance > 0.25f) {
                // a rare lapse of attention: the hand does nothing for a moment
                if (this.random.interval(0.0f, 1.0f) < 0.12f * dt * noise && distance < 6.0f && targetSpeed < 20.0f) {
                    this.lapseUntil = this.clock + this.random.interval(0.15f, 0.4f);
                } else {
                    // The target has moved on during the perception delay; smooth pursuit (below) keeps up with its speed,
                    // the submovement removes the position lag that the delay leaves.
                    float lead = latency * PURSUIT_GAIN;
                    float wantYaw = errYaw + velYaw * lead;
                    float wantPitch = (errPitch + velPitch * lead) * pitchGain;
                    float length = (float) Math.hypot(wantYaw, wantPitch);
                    float ballistic = 0.88f + 0.08f * this.random.interval(0.0f, 1.0f);
                    if (length > 10.0f && this.random.interval(0.0f, 1.0f) < 0.10f + 0.08f * Math.min(2.0f, quick)) {
                        ballistic = 1.03f + 0.07f * this.random.interval(0.0f, 1.0f); // a fast flick shoots past, the next submovement comes back
                    }
                    float sigmaYaw = (0.035f * Math.abs(wantYaw) + 0.10f) * noise;
                    float sigmaPitch = (0.055f * Math.abs(wantPitch) + 0.14f) * noise;
                    this.planYaw = wantYaw * ballistic + this.gauss.sample(this.random) * sigmaYaw;
                    this.planPitch = wantPitch * ballistic + this.gauss.sample(this.random) * sigmaPitch;
                    this.moveLength = Math.max(0.07f, Math.min(0.55f, (0.09f + 0.0042f * length) / quick)) * this.random.interval(0.9f, 1.1f);
                    this.moveTime = 0.0f;
                    this.emittedFraction = 0.0f;
                    this.moving = true;
                }
            }
        }

        // Smooth pursuit: the eyes and hand follow a moving target continuously at about 90 % of its perceived speed
        // (once it has been noticed), the submovements above only fix the position.
        if (this.clock >= this.acquiredAt) {
            outYaw += PURSUIT_GAIN * velYaw * dt;
            outPitch += PURSUIT_GAIN * velPitch * pitchGain * dt;
        }

        // no frame turns faster, or speeds up faster, than a wrist can
        if (dt > 0.0f) {
            float velYaw2 = outYaw / dt;
            float velPitch2 = outPitch / dt;
            float speedLimit = MAX_SPEED * Math.max(1.0f, quick);
            float accelLimit = MAX_ACCEL * dt;
            velYaw2 = Math.max(this.lastVelYaw - accelLimit, Math.min(this.lastVelYaw + accelLimit, Math.max(-speedLimit, Math.min(speedLimit, velYaw2))));
            velPitch2 = Math.max(this.lastVelPitch - accelLimit, Math.min(this.lastVelPitch + accelLimit, Math.max(-speedLimit, Math.min(speedLimit, velPitch2))));
            outYaw = velYaw2 * dt;
            outPitch = velPitch2 * dt;
            this.lastVelYaw = velYaw2;
            this.lastVelPitch = velPitch2;
        }

        // slow drift and a fast tremor, as a difference of offsets so they add no net movement
        float driftYaw = AimNoise.sample(this.clock * 0.9f + this.phase) * 0.55f * noise;
        float driftPitch = AimNoise.sample(this.clock * 0.8f + this.phase + 300.0f) * 0.4f * noise;
        float shakeYaw = AimNoise.sample(this.clock * 9.0f + this.phase + 600.0f) * 0.07f * noise;   // noise, not a sine: a fixed frequency shows up in a spectrum
        float shakePitch = AimNoise.sample(this.clock * 8.0f + this.phase + 900.0f) * 0.06f * noise;
        float tYaw = driftYaw + shakeYaw;
        float tPitch = driftPitch + shakePitch;
        outYaw += tYaw - this.tremorYaw;
        outPitch += tPitch - this.tremorPitch;
        this.tremorYaw = tYaw;
        this.tremorPitch = tPitch;
        return new float[]{outYaw, outPitch};
    }
}
