package dev.slinky.speedtelly;

import dev.slinky.module.impl.AimSpring;
import dev.slinky.speedtelly.core.BridgeCycle;
import dev.slinky.speedtelly.core.TurnPath;
import java.util.HashSet;
import java.util.Random;

/**
 * Speed Telly controller for Minecraft 1.8.9 (no game classes, so it can be simulated headless).
 *
 * The cycle is the one from Speed Telly by DanielAtias ({@link BridgeCycle}, {@link TurnPath}; GPL-3.0-only, see
 * NOTICE-SpeedTelly.txt): sprint-jump along the bridge line, turn the camera half way round in the air, build a row of
 * blocks from the front face of the last block of the line while still flying, turn back to the line and jump again from
 * the block that was just landed on. The 1.21 original relies on mechanics that 1.8.9 does not have, so the flight
 * planning here is new: it predicts where the player will land, places exactly as many blocks as are needed to land on,
 * and presses the movement keys that keep the player moving along the line for the camera angle of that moment.
 *
 * Bridges run along one of the four compass directions (the one closest to the way the player faces when it starts).
 */
public final class TellyBridge {
    public interface World {
        boolean solid(int x, int y, int z);
    }

    /** State of the player as the game holds it at the START of a tick (after the previous tick's movement). */
    public static final class Body {
        public double x, y, z, vx, vy, vz;
        public boolean onGround;
        public float yaw, pitch;
    }

    public static final class Settings {
        /** Smallest number of ticks between two placements. */
        public int placeDelay = 1;
        /** Duration of the half turn to the blocks, in ticks. */
        public float turnTicks = 4.0f;
        /** Duration of the turn back to the line, in ticks. */
        public float returnTicks = 3.5f;
        /** Stiffness of the camera while it follows the face (1/s). */
        public float stiffness = 55.0f;
        /** 0 = exact aim points, 1 = natural variation of aim point and timing. */
        public float variation = 1.0f;
        /** Extra blocks to keep in front of the landing spot. */
        public int margin = 0;
    }

    public static final class Plan {
        public boolean forward, back, left, right, jump, sprint, click;

        void clear() {
            forward = back = left = right = jump = sprint = click = false;
        }
    }

    public enum Cam {
        FORWARD, TURN_BACK, TRACK, TURN_FWD
    }

    public static final int NONE = Integer.MIN_VALUE;
    private static final double EYE = 1.62;
    private static final double HALF_WIDTH = 0.3;
    /** The jump is planned to land this far past the start of the last block of the row. */
    private static final double LAND_AT = 0.85;
    /** Take off when the player is this close to the front of the last block. */
    private static final double TAKEOFF_REACH = 0.30;

    private final Settings settings;
    private final Random random;
    private final BridgeCycle cycle = new BridgeCycle();
    private final TurnPath path = new TurnPath();
    private final AimSpring spring = new AimSpring();
    private final HashSet<Integer> placed = new HashSet<Integer>();
    private final Plan plan = new Plan();
    private final float[] cameraOut = new float[2];

    private boolean active, failed;
    private int dx, dz, bridgeY, latCell;
    private float dirYaw, pitchForward;
    private Cam cam = Cam.FORWARD;
    private float camYaw, camPitch;
    private long lastSample;
    private float turnSign = 1.0f;
    private float forwardBias;
    private float latOff, heightOff;
    private long tick, lastClickTick = -100;
    private int airTicks, sector;
    private int tip = NONE, tipAssumed = NONE;
    private boolean needChain, holding, planned, jumpWillNeedChain;
    private int endIdx;
    private double aimEnd;
    private final Body now = new Body();
    private World world;
    private boolean turnDone;

    // diagnostics for the simulator
    public int placements, jumps, restarts;

    public TellyBridge(Settings settings, Random random) {
        this.settings = settings;
        this.random = random;
    }

    // ------------------------------------------------------------------ geometry

    private double along(double x, double z) {
        return x * dx + z * dz;
    }

    private double lateral(double x, double z) {
        return -x * dz + z * dx;
    }

    private double worldX(double a, double l) {
        return a * dx - l * dz;
    }

    private double worldZ(double a, double l) {
        return a * dz + l * dx;
    }

    private boolean solidLane(int i) {
        int cx = (int) Math.floor(worldX(i + 0.5, latCell + 0.5));
        int cz = (int) Math.floor(worldZ(i + 0.5, latCell + 0.5));
        return this.world.solid(cx, this.bridgeY, cz);
    }

    private static float wrap(float angle) {
        angle %= 360.0f;
        if (angle >= 180.0f) {
            angle -= 360.0f;
        } else if (angle < -180.0f) {
            angle += 360.0f;
        }
        return angle;
    }

    // ------------------------------------------------------------------ lifecycle

    /**
     * Starts a bridge from where the player stands.
     *
     * @return false when it cannot start (not on the ground, not on a block, not facing a compass direction)
     */
    public boolean begin(Body b, World w, float pitchHint) {
        this.active = false;
        if (!b.onGround) {
            return false;
        }
        float yaw = wrap(b.yaw);
        int best = 0;
        float bestDiff = 1000.0f;
        for (int k = 0; k < 4; k++) {
            float diff = Math.abs(wrap(yaw - 90.0f * k));
            if (diff < bestDiff) {
                bestDiff = diff;
                best = k;
            }
        }
        if (bestDiff > 30.0f) {
            return false;
        }
        // yaw 0 = +z, 90 = -x, 180 = -z, 270 = +x
        this.dx = best == 1 ? -1 : best == 3 ? 1 : 0;
        this.dz = best == 0 ? 1 : best == 2 ? -1 : 0;
        this.dirYaw = b.yaw + wrap(90.0f * best - b.yaw);
        this.world = w;
        // the block under the feet has its top at the feet
        this.bridgeY = (int) Math.round(b.y) - 1;
        this.latCell = (int) Math.floor(lateral(b.x, b.z));
        if (!w.solid((int) Math.floor(b.x), this.bridgeY, (int) Math.floor(b.z))) {
            return false;
        }
        this.pitchForward = Math.max(35.0f, Math.min(85.0f, pitchHint));
        this.cycle.reset();
        this.placed.clear();
        this.spring.reset();
        this.cam = Cam.FORWARD;
        this.camYaw = b.yaw;
        this.camPitch = b.pitch;
        this.lastSample = 0;
        this.airTicks = 0;
        this.sector = 0;
        this.failed = false;
        this.holding = false;
        this.lastClickTick = -100;
        this.rollAim();
        this.active = true;
        return true;
    }

    /** True when some block of the lane within {@code cells} cells ahead of the player is missing (there is something to bridge). */
    public boolean gapAhead(Body b, int cells) {
        int i = (int) Math.floor(along(b.x, b.z));
        for (int k = 1; k <= cells; k++) {
            if (!solidLane(i + k)) {
                return true;
            }
        }
        return false;
    }

    public void stop() {
        this.active = false;
        this.cycle.stop();
    }

    public boolean active() {
        return this.active && !this.failed;
    }

    public boolean failed() {
        return this.failed;
    }

    public Cam cam() {
        return this.cam;
    }

    public BridgeCycle.Stage stage() {
        return this.cycle.stage();
    }

    public Plan plan() {
        return this.plan;
    }

    public float directionYaw() {
        return this.dirYaw;
    }

    public int bridgeLevel() {
        return this.bridgeY;
    }

    public int tipIndex() {
        return this.tip;
    }

    private void rollAim() {
        float v = this.settings.variation;
        this.latOff = (float) (random.nextGaussian() * 0.10 * v);
        this.latOff = Math.max(-0.22f, Math.min(0.22f, this.latOff));
        this.heightOff = (float) (random.nextGaussian() * 0.10 * v);
        this.heightOff = Math.max(-0.2f, Math.min(0.2f, this.heightOff));
    }

    // ------------------------------------------------------------------ prediction

    /**
     * Along-line coordinate where the feet come back to the bridge surface.
     *
     * @param accel horizontal acceleration along the line while airborne: 0 = coast, +1 = push on, -1 = brake
     */
    private double predictLanding(double a, double yFeet, double va, double vy, boolean grounded, int accel) {
        double surface = this.bridgeY + 1.0;
        boolean first = grounded;
        if (grounded) {
            vy = 0.42;
            va += 0.2;
        }
        for (int t = 0; t < 40; t++) {
            if (first) {
                va += 0.13 * 0.98;
            } else if (accel > 0) {
                va += 0.0196;
            } else if (accel < 0) {
                va -= 0.0255;
            }
            a += va;
            double next = yFeet + vy;
            if (vy < 0 && next <= surface) {
                return a;
            }
            yFeet = next;
            vy = (vy - 0.08) * 0.98;
            va *= first ? 0.546 : 0.91;
            first = false;
        }
        return a;
    }

    private int scanTip() {
        int i = (int) Math.floor(along(now.x, now.z));
        int found = NONE;
        for (int k = 0; k <= 8; k++) {
            if (solidLane(i - k)) {
                found = i - k;
                break;
            }
        }
        if (found == NONE) {
            return NONE;
        }
        int guard = 0;
        while (solidLane(found + 1) && guard++ < 60) {
            found++;
        }
        return found;
    }

    private int supportIndex() {
        double a = along(now.x, now.z);
        int hi = (int) Math.floor(a + HALF_WIDTH);
        int lo = (int) Math.floor(a - HALF_WIDTH);
        for (int i = hi; i >= lo; i--) {
            if (solidLane(i)) {
                return i;
            }
        }
        return NONE;
    }

    // ------------------------------------------------------------------ tick

    /** Once per game tick, before the player's movement of that tick. Fills {@link #plan()}. */
    public void tick(long tickIndex, Body b, World w) {
        this.plan.clear();
        if (!this.active || this.failed) {
            return;
        }
        this.tick = tickIndex;
        this.world = w;
        this.now.x = b.x;
        this.now.y = b.y;
        this.now.z = b.z;
        this.now.vx = b.vx;
        this.now.vy = b.vy;
        this.now.vz = b.vz;
        this.now.onGround = b.onGround;
        this.now.yaw = b.yaw;
        this.now.pitch = b.pitch;
        this.airTicks = b.onGround ? 0 : this.airTicks + 1;
        if (b.onGround) {
            this.planned = false;
        }

        double a = along(b.x, b.z);
        double vA = along(b.vx, b.vz);

        if (b.y < this.bridgeY + 0.5) {
            this.failed = true;
            return;
        }
        this.tip = scanTip();
        if (this.tip == NONE) {
            if (b.onGround) {
                this.failed = true;
            }
            return;
        }
        this.tipAssumed = this.tip;
        double plane = this.tip + 1.0;

        // ---- how far this jump goes and how many blocks it needs
        int accel = 0;
        boolean jumpNeedsChain = false;
        if (b.onGround) {
            double natural = predictLanding(a, b.y, vA, 0.0, true, 1);
            jumpNeedsChain = (int) Math.floor(natural - LAND_AT) > this.tip;
            this.jumpWillNeedChain = jumpNeedsChain;
        } else {
            if (!this.planned) {
                double natural = predictLanding(a, b.y, vA, b.vy, false, 1);
                this.endIdx = Math.max(this.tip, (int) Math.floor(natural - LAND_AT) + this.settings.margin);
                this.aimEnd = this.endIdx + LAND_AT;
                this.planned = true;
            }
            if (this.tip < this.endIdx) {
                double coast = predictLanding(a, b.y, vA, b.vy, false, 0);
                if (coast > this.aimEnd + 0.1) {
                    accel = -1;
                } else if (coast < this.aimEnd - 0.1) {
                    accel = 1;
                }
            } else if (this.endIdx > this.settings.margin - 100) {
                double coast = predictLanding(a, b.y, vA, b.vy, false, 0);
                if (coast > this.aimEnd + 0.1) {
                    accel = -1;
                } else if (coast < this.aimEnd - 0.1) {
                    accel = 1;
                }
            }
        }
        this.needChain = !b.onGround && this.planned && this.tip < this.endIdx;

        double lat = lateral(b.x, b.z);
        double latV = lateral(b.vx, b.vz);
        this.forwardBias = (float) Math.max(-6.0, Math.min(6.0, -(40.0 * (lat - (this.latCell + 0.5)) + 90.0 * latV)));
        boolean aligned = Math.abs(wrap(this.dirYaw + this.forwardBias - b.yaw)) <= 3.5f;
        boolean standing = false;
        int support = supportIndex();
        if (b.onGround && support != NONE) {
            standing = this.placed.contains(support);
        }

        // ---- the cycle
        this.holding = false;
        if (this.cycle.stage() == BridgeCycle.Stage.STOPPED && b.onGround) {
            this.cycle.reset();
            this.restarts++;
        }
        BridgeCycle.Stage stage = this.cycle.stage();
        boolean mayJump = aligned;
        boolean rebound = stage == BridgeCycle.Stage.PLACING || stage == BridgeCycle.Stage.LANDING;
        if (b.onGround) {
            if (jumpNeedsChain && !rebound) {
                // run to the edge, jump from it
                boolean falling = a + 0.45 > plane + 0.3;
                mayJump = aligned && ((plane - a) <= TAKEOFF_REACH || falling);
                if (falling && !aligned) {
                    mayJump = true;
                }
            }
            if (mayJump && stage == BridgeCycle.Stage.IDLE) {
                if (jumpNeedsChain) {
                    this.cycle.approachLedge();
                } else {
                    this.cycle.tick(true, b.vy, false, false, false);
                }
            }
        }
        boolean stepCycle = !(b.onGround && !mayJump);
        if (stepCycle) {
            this.cycle.tick(b.onGround, b.vy, !this.needChain, standing, b.y < this.bridgeY + 0.5);
            this.plan.jump = this.cycle.jump();
            if (this.plan.jump) {
                this.jumps++;
            }
        } else {
            this.holding = true;
        }

        // ---- camera phases
        updateCamera(a, vA, this.plan.jump);

        // ---- keys: on the ground run forward; in the air push, brake or coast, whatever the camera angle is
        if (this.holding && !aligned) {
            // waiting on the ground for the camera: do not walk off the end
        } else if (b.onGround || this.plan.jump) {
            keys(wrap(this.dirYaw - b.yaw), true);
        } else if (accel > 0) {
            keys(wrap(this.dirYaw - b.yaw), true);
        } else if (accel < 0) {
            keys(wrap(this.dirYaw + 180.0f - b.yaw), true);
        } else {
            keys(0, false);
        }
        this.plan.sprint = true;

        // ---- placement
        this.plan.click = !b.onGround && this.needChain
                && this.tick - this.lastClickTick >= Math.max(1, this.settings.placeDelay)
                && (this.cam == Cam.TURN_BACK || this.cam == Cam.TRACK);
    }

    private void keys(float rel, boolean any) {
        if (!any) {
            return;
        }
        if (Math.abs(rel - this.sector * 45.0f) > 27.5f) {
            this.sector = Math.round(rel / 45.0f);
        }
        switch (this.sector) {
            case 0:
                this.plan.forward = true;
                break;
            case 1:
                this.plan.forward = true;
                this.plan.right = true;
                break;
            case 2:
                this.plan.right = true;
                break;
            case 3:
                this.plan.back = true;
                this.plan.right = true;
                break;
            case -1:
                this.plan.forward = true;
                this.plan.left = true;
                break;
            case -2:
                this.plan.left = true;
                break;
            case -3:
                this.plan.back = true;
                this.plan.left = true;
                break;
            default:
                this.plan.back = true;
                break;
        }
    }

    private void updateCamera(double a, double vA, boolean takeoff) {
        long sample = this.tick * TurnPath.SAMPLES_PER_TICK;
        switch (this.cam) {
            case FORWARD:
                // The jump pushed along the camera this tick; from now on the camera may leave the line.
                if (takeoff && this.jumpWillNeedChain) {
                    startTurnBack(sample, a, vA, true);
                } else if (!this.now.onGround && this.planned && this.tip < this.endIdx) {
                    startTurnBack(sample, a, vA, false);
                }
                break;
            case TURN_BACK:
                if (this.turnDone || this.path.finished(sample)) {
                    this.cam = Cam.TRACK;
                    this.turnDone = false;
                }
                break;
            case TRACK:
                if (this.tipAssumed >= this.endIdx) {
                    startTurnForward(sample);
                }
                break;
            case TURN_FWD:
                if (this.turnDone || this.path.finished(sample)) {
                    this.cam = Cam.FORWARD;
                    this.turnDone = false;
                    this.spring.reset();
                    // the view has come all the way round: call it the same angle again so the numbers stay small
                    this.camYaw = this.dirYaw + wrap(this.camYaw - this.dirYaw);
                } else if (this.planned && this.tip < this.endIdx && !this.now.onGround) {
                    startTurnBack(sample, a, vA, false);
                }
                break;
            default:
                break;
        }
    }

    private void startTurnBack(long sample, double a, double vA, boolean fromTakeoff) {
        rollAim();
        int ticks = Math.max(2, Math.round(this.settings.turnTicks * (1.0f + 0.12f * (float) random.nextGaussian() * this.settings.variation)));
        this.turnSign = random.nextBoolean() ? 1.0f : -1.0f;
        // where the player will be when the turn arrives
        int lead = ticks;
        double[] future = advance(a, this.now.y, vA, this.now.vy, Math.max(1, lead), fromTakeoff || this.now.onGround);
        int tipGuess = this.tipAssumed;
        float[] aim = aimAngles(tipGuess, future[0], lateral(this.now.x, this.now.z), future[1] + EYE);
        float yawTo = this.dirYaw + this.turnSign * 180.0f + wrap(aim[0] - (this.dirYaw + 180.0f));
        this.path.begin(sample, ticks * TurnPath.SAMPLES_PER_TICK, this.camYaw, this.camPitch, yawTo, aim[1]);
        this.path.useSweepSpeed(0.42 + 0.08 * random.nextDouble());
        this.turnDone = false;
        this.cam = Cam.TURN_BACK;
    }

    private void startTurnForward(long sample) {
        int ticks = Math.max(2, Math.round(this.settings.returnTicks * (1.0f + 0.12f * (float) random.nextGaussian() * this.settings.variation)));
        // finish the turn the short way round
        float yawTo = this.camYaw + wrap(this.dirYaw - this.camYaw);
        this.path.begin(sample, ticks * TurnPath.SAMPLES_PER_TICK, this.camYaw, this.camPitch, yawTo, this.pitchForward);
        this.path.useSweepSpeed(0.45 + 0.08 * random.nextDouble());
        this.turnDone = false;
        this.cam = Cam.TURN_FWD;
    }

    /** Rough flight model: along coordinate and feet height after the given number of ticks (no key pushes). */
    private double[] advance(double a, double yFeet, double va, double vy, int ticks, boolean fromGround) {
        boolean first = fromGround;
        if (first) {
            vy = 0.42;
            va += 0.2;
        }
        for (int t = 0; t < ticks; t++) {
            if (first) {
                va += 0.13 * 0.98;
            }
            a += va;
            yFeet += vy;
            vy = (vy - 0.08) * 0.98;
            va *= first ? 0.546 : 0.91;
            first = false;
        }
        return new double[]{a, Math.max(yFeet, this.bridgeY + 1.0)};
    }

    /** Camera angles that put the crosshair on the front face of block {@code tipIdx} from the given eye position. */
    private float[] aimAngles(int tipIdx, double eyeA, double eyeL, double eyeY) {
        double pa = tipIdx + 1.0 - 0.03;
        double center = this.latCell + 0.5;
        // aim at the part of the face the eye is already over (within the middle of the face)
        double pl = Math.max(eyeL - 0.12, Math.min(eyeL + 0.12, center + this.latOff));
        pl = Math.max(center - 0.35, Math.min(center + 0.35, pl));
        double py = this.bridgeY + 0.5 + this.heightOff;
        double da = pa - eyeA, dl = pl - eyeL, dy = py - eyeY;
        // Right above the face the direction to it is ill-defined and tiny lateral errors would spin the camera:
        // keep the view pointing back along the line and let the pitch do the work.
        double back = Math.max(-da, 0.0);
        double steer = Math.max(back, 0.9);
        double wa = -steer, wl = dl;
        double wx = wa * dx - wl * dz;
        double wz = wa * dz + wl * dx;
        float yaw = (float) Math.toDegrees(Math.atan2(-wx, wz));
        double sideways = Math.cos(Math.atan2(dl, steer));
        float pitch = (float) Math.toDegrees(Math.atan2(-dy, Math.max(back / Math.max(sideways, 0.5), 0.08)));
        return new float[]{yaw, Math.max(-90.0f, Math.min(90.0f, pitch))};
    }

    // ------------------------------------------------------------------ clicks

    /** True when the crosshair rests on the front face of the last block of the line. */
    public boolean acceptHit(int x, int y, int z, int nx, int ny, int nz) {
        if (!this.active || this.tip == NONE || ny != 0 || nx != this.dx || nz != this.dz || y != this.bridgeY) {
            return false;
        }
        int cx = (int) Math.floor(worldX(this.tip + 0.5, this.latCell + 0.5));
        int cz = (int) Math.floor(worldZ(this.tip + 0.5, this.latCell + 0.5));
        return x == cx && z == cz;
    }

    /** The adapter pressed the use key on an accepted hit. */
    public void clicked() {
        this.placed.add(this.tip + 1);
        this.tipAssumed = this.tip + 1;
        this.lastClickTick = this.tick;
        this.placements++;
        if (this.cycle.stage() == BridgeCycle.Stage.BRIDGE_FLIGHT) {
            this.cycle.beginPlacement();
        }
        if (random.nextInt(3) == 0) {
            rollAim();
        }
    }

    // ------------------------------------------------------------------ camera (per rendered frame)

    /**
     * Advances the camera to the given moment (tick * 400 + fraction of a tick * 400, in sample units).
     *
     * @return {yaw, pitch}, absolute and unwrapped; valid until the next call
     */
    public float[] camera(long sample) {
        if (!this.active || this.failed) {
            this.cameraOut[0] = this.camYaw;
            this.cameraOut[1] = this.camPitch;
            return this.cameraOut;
        }
        float dt = Math.max(0.0f, (sample - this.lastSample) / (float) TurnPath.SAMPLES_PER_TICK * 0.05f);
        this.lastSample = sample;
        if (this.cam == Cam.TURN_BACK || this.cam == Cam.TURN_FWD) {
            this.camYaw = this.path.yawAt(sample);
            this.camPitch = this.path.pitchAt(sample);
            if (this.path.finished(sample)) {
                this.turnDone = true;
            }
            this.spring.reset();
        } else {
            float targetYaw, targetPitch;
            if (this.cam == Cam.TRACK && this.tipAssumed != NONE) {
                double a = along(this.now.x, this.now.z);
                double vA = along(this.now.vx, this.now.vz);
                double[] next = advance(a, this.now.y, vA, this.now.vy, 1, false);
                float[] aim = aimAngles(this.tipAssumed, next[0], lateral(this.now.x, this.now.z), next[1] + EYE);
                targetYaw = this.camYaw + wrap(aim[0] - this.camYaw);
                targetPitch = aim[1];
            } else {
                targetYaw = this.camYaw + wrap(this.dirYaw + this.forwardBias - this.camYaw);
                targetPitch = this.pitchForward;
            }
            float[] step = this.spring.step(targetYaw - this.camYaw, targetPitch - this.camPitch, this.settings.stiffness, dt);
            this.camYaw += step[0];
            this.camPitch += step[1];
        }
        this.cameraOut[0] = this.camYaw;
        this.cameraOut[1] = this.camPitch;
        return this.cameraOut;
    }

    /**
     * Tells the controller where the player's camera really is. Only for a large disagreement (the player grabbed the
     * mouse, a plugin turned the view): small differences are just mouse quantization, which the game carries over.
     */
    public void resync(float yaw, float pitch) {
        this.camYaw = this.camYaw + wrap(yaw - this.camYaw);
        this.camPitch = pitch;
        this.spring.reset();
        this.path.clear();
        if (this.cam == Cam.TURN_BACK || this.cam == Cam.TURN_FWD) {
            this.cam = Cam.FORWARD;
        }
    }

    public float cameraYaw() {
        return this.camYaw;
    }

    public float cameraPitch() {
        return this.camPitch;
    }
}
