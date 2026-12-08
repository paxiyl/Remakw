package dev.slinky.client.inventory;

import dev.slinky.client.RecoveredMath;
import dev.slinky.client.rotation.RotationMath;

public strictfp final class RefillSelection {
    private RefillSelection() {
    }

    public static int classify(int type, int damage, boolean soups, boolean pots, boolean nonHealth) {
        if (type == 0) {
            return 0;
        }
        if (type == 282) {
            return soups ? 2 : 1;
        }
        if (type == 373 && pots && (damage & 0x4000) != 0) {
            return (damage & 0xF) != 5 && !nonHealth ? 1 : 2;
        }
        return 1;
    }

    public static Result choose(byte[] mask, int previous, float angle, Gates gates) {
        float x = previous % 9;
        float y = previous / 9;
        float bestScore = Float.MAX_VALUE;
        float secondScore = Float.MAX_VALUE;
        float emptyScore = Float.MAX_VALUE;
        float bestBearing = 0.0f;
        float secondBearing = 0.0f;
        float emptyBearing = 0.0f;
        int best = -1;
        int second = -1;
        int empty = -1;
        for (int slot = 0; slot < 27; ++slot) {
            boolean replaces;
            int mark = mask[slot] & 0xFF;
            if (mark != 2 && (mark != 0 || gates.skipEmpty())) continue;
            float dx = (float)(slot % 9) - x;
            float dy = (float)(slot / 9) - y;
            float distance = RecoveredMath.floatDistance(dx, dy);
            float bearing = RotationMath.atan2(dy, dx);
            float angular = RotationMath.abs(RotationMath.wrap(bearing - angle)) * 0.5f;
            float score = distance * 1.2f + angular;
            if (mark == 0) {
                if (!(emptyScore < score)) {
                    emptyBearing = bearing;
                }
                if (!(score > emptyScore)) {
                    empty = slot;
                }
                emptyScore = RotationMath.min(emptyScore, score);
                continue;
            }
            boolean bl = replaces = !(score > bestScore);
            if (replaces) {
                secondScore = bestScore;
                second = best;
            }
            if (!(bestScore < score)) {
                secondBearing = bestBearing;
            }
            if (replaces) {
                bestBearing = bearing;
                best = slot;
            }
            bestScore = RotationMath.min(bestScore, score);
        }
        if (bestScore > emptyScore && gates.chooseEmpty()) {
            return new Result(empty, emptyScore, emptyBearing);
        }
        return second != -1 && (double)bestScore * 1.5 > (double)secondScore && gates.chooseSecond() ? new Result(second, secondScore, secondBearing) : new Result(best, bestScore, bestBearing);
    }

    public strictfp static final class Result {
        public final int slot;
        public final float score;
        public final float bearing;

        Result(int slot, float score, float bearing) {
            this.slot = slot;
            this.score = score;
            this.bearing = bearing;
        }
    }

    public static interface Gates {
        public boolean skipEmpty();

        public boolean chooseEmpty();

        public boolean chooseSecond();
    }
}

