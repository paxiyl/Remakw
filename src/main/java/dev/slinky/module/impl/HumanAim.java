package dev.slinky.module.impl;

/**
 * Camera motion for aiming that follows the shape of a real hand movement instead of a mechanical ease.
 *
 * Three things stack: a short reaction delay (chosen by the caller) before a move from rest begins, a first-order filter on the aim target
 * (so a new target never produces a jump, and speed starts at zero with zero acceleration), and a slightly underdamped
 * spring toward the filtered target. Together the speed is a bell: it rises smoothly, peaks early, and tapers into the
 * target with a tiny overshoot that settles back, like a real mouse move. Pitch is a little slower than yaw, as with a
 * wrist, so the path curves instead of running in a straight line. A target that moves by less than a degree is held,
 * so jitter in the point being aimed at never reaches the camera.
 */
public final class HumanAim {
    private static final float DAMPING = 0.85f;
    private static final float DEFAULT_TAU_YAW = 0.040f;
    private static final float DEFAULT_TAU_PITCH = 0.052f;
    private static final float HOLD = 1.0f;

    private float tauYaw = DEFAULT_TAU_YAW;
    private float tauPitch = DEFAULT_TAU_PITCH;
    private boolean active;
    private boolean holding;
    private float delayLeft;
    private float heldYaw;
    private float heldPitch;
    private float filteredYaw;
    private float filteredPitch;
    private float speedYaw;
    private float speedPitch;

    public void reset() {
        this.active = false;
        this.holding = false;
        this.delayLeft = 0.0f;
        this.speedYaw = 0.0f;
        this.speedPitch = 0.0f;
    }

    /** Time constant of the yaw target filter: a larger value averages jumpy targets (diagonal clutching). */
    public void setYawTau(float seconds) {
        this.tauYaw = Math.max(0.02f, seconds);
    }

    public void setPitchTau(float seconds) {
        this.tauPitch = Math.max(0.015f, seconds);
    }

    public float speedYaw() {
        return this.speedYaw;
    }

    public float speedPitch() {
        return this.speedPitch;
    }

    public boolean moving() {
        return Math.abs(this.speedYaw) + Math.abs(this.speedPitch) > 3.0f;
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

    /**
     * One frame toward a target.
     *
     * @param reaction reaction delay in seconds of a move that starts from rest
     * @return degrees to turn the camera this frame: {yaw, pitch}
     */
    public float[] step(float curYaw, float curPitch, float targetYaw, float targetPitch, float omega, float dt, float reaction) {
        if (!this.active) {
            this.active = true;
            this.filteredYaw = curYaw;
            this.filteredPitch = curPitch;
            this.holding = false;
            this.delayLeft = this.moving() ? 0.0f : Math.max(0.0f, reaction);
        }
        if (!this.holding || Math.abs(wrap(targetYaw - this.heldYaw)) >= HOLD || Math.abs(targetPitch - this.heldPitch) >= HOLD) {
            this.heldYaw = targetYaw;
            this.heldPitch = targetPitch;
            this.holding = true;
        }
        if (this.delayLeft > 0.0f) {
            this.delayLeft -= dt;
            return new float[]{0.0f, 0.0f};
        }
        this.filteredYaw += wrap(this.heldYaw - this.filteredYaw) * (1.0f - (float) Math.exp(-dt / this.tauYaw));
        this.filteredPitch += (this.heldPitch - this.filteredPitch) * (1.0f - (float) Math.exp(-dt / this.tauPitch));
        float omegaPitch = omega * 0.85f;
        int n = Math.max(1, (int) Math.ceil(dt / 0.004f));
        float h = dt / n;
        float errYaw = wrap(this.filteredYaw - curYaw);
        float errPitch = this.filteredPitch - curPitch;
        float moveYaw = 0.0f;
        float movePitch = 0.0f;
        for (int k = 0; k < n; k++) {
            this.speedYaw += (omega * omega * errYaw - 2.0f * DAMPING * omega * this.speedYaw) * h;
            this.speedPitch += (omegaPitch * omegaPitch * errPitch - 2.0f * DAMPING * omegaPitch * this.speedPitch) * h;
            moveYaw += this.speedYaw * h;
            movePitch += this.speedPitch * h;
            errYaw -= this.speedYaw * h;
            errPitch -= this.speedPitch * h;
        }
        return new float[]{moveYaw, movePitch};
    }

    /** No target any more: the camera keeps its momentum and coasts to rest. */
    public float[] coast(float omega, float dt) {
        if (!this.moving()) {
            this.reset();
            return new float[]{0.0f, 0.0f};
        }
        int n = Math.max(1, (int) Math.ceil(dt / 0.004f));
        float h = dt / n;
        float moveYaw = 0.0f;
        float movePitch = 0.0f;
        for (int k = 0; k < n; k++) {
            this.speedYaw -= 2.0f * DAMPING * omega * this.speedYaw * h;
            this.speedPitch -= 2.0f * DAMPING * omega * 0.85f * this.speedPitch * h;
            moveYaw += this.speedYaw * h;
            movePitch += this.speedPitch * h;
        }
        this.active = false;
        this.holding = false;
        return new float[]{moveYaw, movePitch};
    }
}
