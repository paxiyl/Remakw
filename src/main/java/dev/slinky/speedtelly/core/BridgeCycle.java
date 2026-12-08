/*
 * Speed Telly, copyright (C) 2026 DanielAtias. Original developer: DanielAtias. Playtester: GriGlow.
 * Security guardian: aliaggah. Licensed under the GNU General Public License, version 3 only.
 *
 * Modified for Slinky Remake (Minecraft 1.8.9): only the package name changed. This file is otherwise the original
 * pure-Java core class of Speed Telly 1.6.28 and must keep these notices. See NOTICE-SpeedTelly.txt in the repository root.
 */
package dev.slinky.speedtelly.core;

/** One step per movement tick. The platform adapter supplies observations and applies inputs. */
public final class BridgeCycle {
    public enum Stage {
        IDLE, RUN_UP, RUN_UP_TAKEOFF, RUN_UP_FLIGHT, BRIDGE_TAKEOFF, BRIDGE_FLIGHT,
        PLACING, LANDING, STOPPED
    }

    private Stage stage = Stage.IDLE;
    private boolean jump;
    private boolean rebound;

    public boolean canFinishOnRelease() {
        return stage == Stage.BRIDGE_FLIGHT || stage == Stage.PLACING || stage == Stage.LANDING
                || (stage == Stage.BRIDGE_TAKEOFF && !rebound);
    }

    public void reset() {
        stage = Stage.IDLE;
        jump = false;
        rebound = false;
    }

    public void stop() {
        stage = Stage.STOPPED;
        jump = false;
    }

    public void tick(boolean grounded, double verticalVelocity, boolean placedBelow,
                     boolean standingOnPlacement, boolean belowBridge) {
        jump = false;
        rebound = false;
        switch (stage) {
            case IDLE:
                if (grounded) stage = Stage.RUN_UP;
                break;
            case RUN_UP:
                if (grounded) tapFor(Stage.RUN_UP_TAKEOFF);
                else stop();
                break;
            case RUN_UP_TAKEOFF:
                if (!grounded && verticalVelocity > 0) stage = Stage.RUN_UP_FLIGHT;
                else stop();
                break;
            case RUN_UP_FLIGHT:
                if (grounded) tapFor(Stage.BRIDGE_TAKEOFF);
                break;
            case BRIDGE_TAKEOFF:
                if (!grounded && verticalVelocity > 0) stage = Stage.BRIDGE_FLIGHT;
                else stop();
                break;
            case BRIDGE_FLIGHT:
                if (grounded || belowBridge) stop();
                break;
            case PLACING:
            case LANDING:
                if (grounded) {
                    if (standingOnPlacement) {
                        tapFor(Stage.BRIDGE_TAKEOFF);
                        rebound = true;
                    } else stop();
                } else if (belowBridge) {
                    stop();
                } else if (placedBelow) {
                    foundSupport();
                }
                break;
            default:
                break;
        }
    }

    /** A player already on the launch ledge has completed the runway approach. */
    public void approachLedge() {
        if (stage == Stage.IDLE) stage = Stage.RUN_UP_FLIGHT;
    }

    public void beginPlacement() {
        if (stage == Stage.BRIDGE_FLIGHT) stage = Stage.PLACING;
    }

    /** A use press can create support before this tick's movement is sampled. */
    public void foundSupport() {
        if (stage == Stage.PLACING) stage = Stage.LANDING;
    }

    private void tapFor(Stage next) {
        jump = true;
        stage = next;
    }

    public Stage stage() { return stage; }
    public boolean jump() { return jump; }
    public boolean backward() { return stage == Stage.PLACING; }
    public boolean moving() { return stage != Stage.IDLE && stage != Stage.STOPPED; }
}
