package dev.slinky.module.impl;

/**
 * Critically damped spring for one camera axis pair. The camera glides to the aim target without overshoot, and the
 * speed is carried over when the target moves (a new block face, a new placement), so the view never snaps from one
 * point to the next: it just bends its path. Uses the exact solution of the damped spring, so any frame time is stable.
 */
public final class AimSpring {
    private float speedYaw;
    private float speedPitch;

    public void reset() {
        this.speedYaw = 0.0f;
        this.speedPitch = 0.0f;
    }

    public float speedYaw() {
        return this.speedYaw;
    }

    public float speedPitch() {
        return this.speedPitch;
    }

    /**
     * @param errYaw   degrees still to turn, target minus current (already wrapped)
     * @param errPitch degrees still to tilt
     * @param omega    stiffness in 1/s; the view settles in roughly 4.5 / omega seconds
     * @param dt       seconds since the last step
     * @return degrees to add to the camera this step: {yaw, pitch}
     */
    public float[] step(float errYaw, float errPitch, float omega, float dt) {
        return new float[]{this.axis(errYaw, omega, dt, true), this.axis(errPitch, omega, dt, false)};
    }

    private float axis(float err, float omega, float dt, boolean yaw) {
        float v = yaw ? this.speedYaw : this.speedPitch;     // camera speed, degrees per second
        float b = -v + omega * err;                           // error rate is -v
        float decay = (float) Math.exp(-omega * dt);
        float errNext = (err + b * dt) * decay;
        float errRateNext = (-v - b * omega * dt) * decay;
        float move = err - errNext;
        if (yaw) {
            this.speedYaw = -errRateNext;
        } else {
            this.speedPitch = -errRateNext;
        }
        return move;
    }
}
