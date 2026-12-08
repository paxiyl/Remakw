package dev.slinky.module.augustus;

/**
 * Port of OpenAugustus {@code KnockbackTrajectoryUtil}: the knockback a hit would give a target (vanilla's 0.4
 * horizontal push plus the sprint/enchantment push of 0.5 along the attacker's yaw) and a tick-by-tick flight
 * simulation used by the Dynamic displacement mode to find the yaw that throws the target off an edge.
 *
 * <p>The world is reached through {@link Ground} so the maths can run headlessly.
 */
public final class KnockbackTrajectory {
    /** {@code world.isAirBlock(x, y, z)}. */
    public interface Ground {
        boolean isAir(int x, int y, int z);
    }

    public static final class Result {
        public final boolean fallsOffEdge;
        public final double endX;
        public final double endY;
        public final double endZ;
        public final double dropScore;

        public Result(boolean fallsOffEdge, double endX, double endY, double endZ, double dropScore) {
            this.fallsOffEdge = fallsOffEdge;
            this.endX = endX;
            this.endY = endY;
            this.endZ = endZ;
            this.dropScore = dropScore;
        }
    }

    private KnockbackTrajectory() {
    }

    /** Augustus {@code calculateKnockbackAngleDelta}: angle between the plain knockback and the one at {@code yaw}. */
    public static float angleDelta(double playerX, double playerZ, double targetX, double targetZ, float yaw) {
        double dx = targetX - playerX;
        double dz = targetZ - playerZ;
        double dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < 1.0E-4) {
            return 0.0f;
        }
        double facing = Math.atan2(-dx, dz);
        double rad = (double)yaw * Math.PI / 180.0;
        double baseX = dx / dist * 0.4 - Math.sin(facing) * 0.5;
        double baseZ = dz / dist * 0.4 + Math.cos(facing) * 0.5;
        double dispX = dx / dist * 0.4 - Math.sin(rad) * 0.5;
        double dispZ = dz / dist * 0.4 + Math.cos(rad) * 0.5;
        float base = (float)Math.toDegrees(Math.atan2(baseX, baseZ));
        return Math.abs(wrap180(((float)Math.toDegrees(Math.atan2(dispX, dispZ))) - base));
    }

    /** {@code MathHelper.wrapAngleTo180_float}. */
    public static float wrap180(float value) {
        value %= 360.0f;
        if (value >= 180.0f) {
            value -= 360.0f;
        }
        if (value < -180.0f) {
            value += 360.0f;
        }
        return value;
    }

    /**
     * Augustus {@code simulateKnockback}.
     *
     * @param targetX/Y/Z    predicted position of the hit entity
     * @param motionX/Y/Z    its current motion
     * @param width          its bounding box width
     * @param yaw            attacker yaw whose 0.5 push is applied
     * @param fallLimit      stop once the entity dropped more than this many blocks
     */
    public static Result simulate(Ground ground, double playerX, double playerZ, double targetX, double targetY, double targetZ, double motionX, double motionY, double motionZ, double width, float yaw, int fallLimit) {
        double dx = targetX - playerX;
        double dz = targetZ - playerZ;
        double dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < 1.0E-4) {
            dx = 0.0;
            dz = 1.0;
            dist = 1.0;
        }
        double vx = motionX / 2.0 + dx / dist * 0.4;
        double vy = Math.min(motionY / 2.0 + 0.4, 0.4);
        double vz = motionZ / 2.0 + dz / dist * 0.4;
        double rad = (double)yaw * Math.PI / 180.0;
        vx -= Math.sin(rad) * 0.5;
        vy += 0.1;
        vz += Math.cos(rad) * 0.5;
        double x = targetX;
        double y = targetY;
        double z = targetZ;
        double half = width / 2.0;
        boolean landed = false;
        double drop = 0.0;
        for (int i = 0; i < 100; ++i) {
            x += vx;
            y += vy;
            z += vz;
            boolean support = KnockbackTrajectory.hasGroundSupport(ground, x, y, z, half);
            if (vy < 0.0 && support) {
                landed = true;
                vy = 0.0;
            }
            if (landed) {
                break;
            }
            vy -= 0.08;
            vy *= 0.98;
            vx *= 0.91;
            vz *= 0.91;
            drop += (double)KnockbackTrajectory.measureDropDepth(ground, x, y, z, half, 24);
            if (targetY - y > (double)fallLimit) {
                break;
            }
        }
        boolean falls = !KnockbackTrajectory.hasGroundSupport(ground, x, y, z, half);
        return new Result(falls, x, y, z, drop);
    }

    private static int measureDropDepth(Ground ground, double x, double y, double z, double half, int limit) {
        for (int i = 0; i < limit; ++i) {
            if (KnockbackTrajectory.hasGroundSupport(ground, x, y - (double)i, z, half)) {
                return i;
            }
        }
        return limit;
    }

    private static boolean hasGroundSupport(Ground ground, double x, double y, double z, double half) {
        int minX = (int)Math.floor(x - half);
        int minZ = (int)Math.floor(z - half);
        int maxX = (int)Math.floor(x + half);
        int maxZ = (int)Math.floor(z + half);
        int by = (int)Math.floor(y - 0.05);
        for (int i = minX; i <= maxX; ++i) {
            for (int j = minZ; j <= maxZ; ++j) {
                if (!ground.isAir(i, by, j)) {
                    return true;
                }
            }
        }
        return false;
    }
}
