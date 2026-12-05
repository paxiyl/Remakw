import dev.slinky.speedtelly.TellyBridge;
import dev.slinky.speedtelly.core.TurnPath;
import java.util.HashSet;
import java.util.Random;

/**
 * Headless check of the Speed Telly controller against a model of 1.8.9 player physics (sprint, jump boost, air
 * control, friction, block collisions), the crosshair ray and block placement (reach 4.5, no placing inside the
 * player). No game is needed: the world is a grid of full blocks.
 */
public final class TellySim {
    static final class Grid implements TellyBridge.World {
        final HashSet<Long> blocks = new HashSet<Long>();

        static long key(int x, int y, int z) {
            return ((long) x & 0x3FFFFFFL) << 38 | ((long) y & 0xFFFL) << 26 | ((long) z & 0x3FFFFFFL);
        }

        public boolean solid(int x, int y, int z) {
            return blocks.contains(key(x, y, z));
        }

        void put(int x, int y, int z) {
            blocks.add(key(x, y, z));
        }
    }

    static final class Player {
        double x, y, z, vx, vy, vz;
        boolean onGround, sprinting, collidedH;
        int jumpTicks;
        float yaw, pitch;
    }

    static final class Result {
        boolean fell;
        int ticks, jumps, restarts, placements, hits;
        double distance, maxLateral, peakSpeed;
        double meanSpeed;
        String note = "";
    }

    static boolean trace;
    static int frames = 4;
    static float quantum = 0f;
    static Random jitter = new Random(5);
    final Grid world = new Grid();
    final Player p = new Player();
    int dx, dz;

    // ---------------------------------------------------------------- physics

    boolean hitsBlock(double x, double y, double z) {
        return false;
    }

    double clipY(double my) {
        double x0 = p.x - 0.3, x1 = p.x + 0.3, z0 = p.z - 0.3, z1 = p.z + 0.3;
        double result = my;
        int cx0 = (int) Math.floor(x0 + 1e-9), cx1 = (int) Math.floor(x1 - 1e-9);
        int cz0 = (int) Math.floor(z0 + 1e-9), cz1 = (int) Math.floor(z1 - 1e-9);
        int cyLo = (int) Math.floor(Math.min(p.y, p.y + my) - 1), cyHi = (int) Math.floor(Math.max(p.y + 1.8, p.y + 1.8 + my) + 1);
        for (int cx = cx0; cx <= cx1; cx++) {
            for (int cz = cz0; cz <= cz1; cz++) {
                for (int cy = cyLo; cy <= cyHi; cy++) {
                    if (!world.solid(cx, cy, cz)) {
                        continue;
                    }
                    if (my < 0 && cy + 1 <= p.y + 1e-7) {
                        result = Math.max(result, cy + 1 - p.y);
                    } else if (my > 0 && cy >= p.y + 1.8 - 1e-7) {
                        result = Math.min(result, cy - (p.y + 1.8));
                    }
                }
            }
        }
        return result;
    }

    double clipHorizontal(double m, boolean xAxis) {
        double y0 = p.y, y1 = p.y + 1.8;
        double lo = xAxis ? p.x - 0.3 : p.z - 0.3, hi = xAxis ? p.x + 0.3 : p.z + 0.3;
        double o0 = xAxis ? p.z - 0.3 : p.x - 0.3, o1 = xAxis ? p.z + 0.3 : p.x + 0.3;
        double result = m;
        int cyLo = (int) Math.floor(y0 + 1e-9), cyHi = (int) Math.floor(y1 - 1e-9);
        int cLo = (int) Math.floor(Math.min(lo, lo + m)) - 1, cHi = (int) Math.floor(Math.max(hi, hi + m)) + 1;
        int oLo = (int) Math.floor(o0 + 1e-9), oHi = (int) Math.floor(o1 - 1e-9);
        for (int c = cLo; c <= cHi; c++) {
            for (int o = oLo; o <= oHi; o++) {
                for (int cy = cyLo; cy <= cyHi; cy++) {
                    boolean solid = xAxis ? world.solid(c, cy, o) : world.solid(o, cy, c);
                    if (!solid) {
                        continue;
                    }
                    if (m > 0 && c >= hi - 1e-7) {
                        result = Math.min(result, c - hi);
                    } else if (m < 0 && c + 1 <= lo + 1e-7) {
                        result = Math.max(result, c + 1 - lo);
                    }
                }
            }
        }
        return result;
    }

    void move(double mx, double my, double mz) {
        double dy = clipY(my);
        p.y += dy;
        double ddx = clipHorizontal(mx, true);
        p.x += ddx;
        double ddz = clipHorizontal(mz, false);
        p.z += ddz;
        boolean vertical = my != dy;
        p.collidedH = mx != ddx || mz != ddz;
        p.onGround = vertical && my < 0;
        if (vertical) {
            p.vy = 0;
        }
        if (mx != ddx) {
            p.vx = 0;
        }
        if (mz != ddz) {
            p.vz = 0;
        }
    }

    void physics(TellyBridge.Plan k) {
        float forward = (k.forward ? 1 : 0) - (k.back ? 1 : 0);
        float strafe = (k.left ? 1 : 0) - (k.right ? 1 : 0);
        if (!p.sprinting && forward >= 0.8f && k.sprint) {
            p.sprinting = true;
        }
        if (p.sprinting && (forward < 0.8f || p.collidedH)) {
            p.sprinting = false;
        }
        if (p.jumpTicks > 0) {
            p.jumpTicks--;
        }
        if (Math.abs(p.vx) < 0.005) p.vx = 0;
        if (Math.abs(p.vy) < 0.005) p.vy = 0;
        if (Math.abs(p.vz) < 0.005) p.vz = 0;
        if (k.jump) {
            if (p.onGround && p.jumpTicks == 0) {
                p.vy = 0.42;
                if (p.sprinting) {
                    float f = p.yaw * 0.017453292f;
                    p.vx -= Math.sin(f) * 0.2;
                    p.vz += Math.cos(f) * 0.2;
                }
                p.jumpTicks = 10;
            }
        } else {
            p.jumpTicks = 0;
        }
        strafe *= 0.98f;
        forward *= 0.98f;
        float f4 = 0.91f;
        if (p.onGround) {
            f4 = 0.6f * 0.91f;
        }
        float f = 0.16277136f / (f4 * f4 * f4);
        float friction = p.onGround ? (p.sprinting ? 0.13f : 0.1f) * f : (p.sprinting ? 0.026f : 0.02f);
        float d = strafe * strafe + forward * forward;
        if (d >= 1.0E-4f) {
            d = (float) Math.sqrt(d);
            if (d < 1.0f) d = 1.0f;
            d = friction / d;
            strafe *= d;
            forward *= d;
            float sin = (float) Math.sin(p.yaw * Math.PI / 180.0);
            float cos = (float) Math.cos(p.yaw * Math.PI / 180.0);
            p.vx += strafe * cos - forward * sin;
            p.vz += forward * cos + strafe * sin;
        }
        f4 = 0.91f;
        if (p.onGround) {
            f4 = 0.6f * 0.91f;
        }
        move(p.vx, p.vy, p.vz);
        p.vy -= 0.08;
        p.vy *= 0.98;
        p.vx *= f4;
        p.vz *= f4;
    }

    // ---------------------------------------------------------------- ray + placement

    /** @return {cx, cy, cz, nx, ny, nz, t} of the first block hit, or null. */
    double[] ray(double reach) {
        double ex = p.x, ey = p.y + 1.62, ez = p.z;
        double yr = Math.toRadians(p.yaw), pr = Math.toRadians(p.pitch);
        double lx = -Math.sin(yr) * Math.cos(pr), ly = -Math.sin(pr), lz = Math.cos(yr) * Math.cos(pr);
        double best = Double.MAX_VALUE;
        double[] out = null;
        int x0 = (int) Math.floor(ex - reach) - 1, x1 = (int) Math.floor(ex + reach) + 1;
        int y0 = (int) Math.floor(ey - reach) - 1, y1 = (int) Math.floor(ey + reach) + 1;
        int z0 = (int) Math.floor(ez - reach) - 1, z1 = (int) Math.floor(ez + reach) + 1;
        for (int cx = x0; cx <= x1; cx++) {
            for (int cy = y0; cy <= y1; cy++) {
                for (int cz = z0; cz <= z1; cz++) {
                    if (!world.solid(cx, cy, cz)) {
                        continue;
                    }
                    double tmin = -Double.MAX_VALUE, tmax = Double.MAX_VALUE;
                    int face = -1;
                    double[] o = {ex, ey, ez}, dd = {lx, ly, lz}, lo = {cx, cy, cz};
                    boolean ok = true;
                    for (int axis = 0; axis < 3 && ok; axis++) {
                        if (Math.abs(dd[axis]) < 1e-12) {
                            if (o[axis] < lo[axis] || o[axis] > lo[axis] + 1) ok = false;
                            continue;
                        }
                        double t1 = (lo[axis] - o[axis]) / dd[axis], t2 = (lo[axis] + 1 - o[axis]) / dd[axis];
                        int nearFace = dd[axis] > 0 ? axis * 2 : axis * 2 + 1; // 0:-x 1:+x 2:-y ...
                        double near = Math.min(t1, t2), far = Math.max(t1, t2);
                        if (near > tmin) {
                            tmin = near;
                            face = nearFace;
                        }
                        tmax = Math.min(tmax, far);
                        if (tmin > tmax) ok = false;
                    }
                    if (!ok || tmax < 0 || tmin < 0 || tmin > reach || face < 0) {
                        continue;
                    }
                    if (tmin < best) {
                        best = tmin;
                        int axis = face / 2;
                        int sign = (face % 2 == 0) ? -1 : 1; // entering through the -side when moving +
                        out = new double[]{cx, cy, cz, axis == 0 ? sign : 0, axis == 1 ? sign : 0, axis == 2 ? sign : 0, tmin};
                    }
                }
            }
        }
        return out;
    }

    boolean intersectsPlayer(int cx, int cy, int cz) {
        return p.x - 0.3 < cx + 1 - 1e-7 && p.x + 0.3 > cx + 1e-7 && p.y < cy + 1 - 1e-7 && p.y + 1.8 > cy + 1e-7
                && p.z - 0.3 < cz + 1 - 1e-7 && p.z + 0.3 > cz + 1e-7;
    }

    // ---------------------------------------------------------------- scenario

    Result run(int dirIndex, float yawOffset, double lateralOffset, double startA, int placeDelay, float variation,
               float stiffness, int margin, long seed, int length) {
        Result r = new Result();
        int[][] dirs = {{0, 1}, {-1, 0}, {0, -1}, {1, 0}};
        dx = dirs[dirIndex][0];
        dz = dirs[dirIndex][1];
        float dirYaw = 90.0f * dirIndex;
        // platform: along -8..0, lateral -3..3
        for (int a = -8; a <= 0; a++) {
            for (int l = -3; l <= 3; l++) {
                int cx = (int) Math.floor((a + 0.5) * dx - (l + 0.5) * dz);
                int cz = (int) Math.floor((a + 0.5) * dz + (l + 0.5) * dx);
                world.put(cx, 63, cz);
            }
        }
        p.x = startA * dx - (0.5 + lateralOffset) * dz;
        p.z = startA * dz + (0.5 + lateralOffset) * dx;
        p.y = 64;
        p.onGround = true;
        p.yaw = dirYaw + yawOffset;
        p.pitch = 70;

        TellyBridge.Settings s = new TellyBridge.Settings();
        s.placeDelay = placeDelay;
        s.variation = variation;
        s.stiffness = stiffness;
        s.margin = margin;
        TellyBridge telly = new TellyBridge(s, new Random(seed));
        TellyBridge.Body b = new TellyBridge.Body();
        fill(b);
        if (!telly.begin(b, world, p.pitch)) {
            r.note = "begin failed";
            r.fell = true;
            return r;
        }
        double startAlong = p.x * dx + p.z * dz;
        double speedSum = 0;
        int speedCount = 0;
        double lastAlong = startAlong;
        for (int t = 0; t < 900; t++) {
            fill(b);
            telly.tick(t, b, world);
            TellyBridge.Plan plan = telly.plan();
            if (telly.failed()) {
                r.fell = true;
                r.note = "controller gave up at tick " + t;
                break;
            }
            if (trace) {
                double[] h = ray(4.5);
                System.out.println(String.format("t%3d %-13s %-9s a%6.2f l%5.2f y%5.2f vA%6.3f vy%6.3f yaw%7.1f pit%5.1f gnd%b spr%b tip%d keys%s%s%s%s%s clk%b hit%s",
                        t, telly.stage(), telly.cam(), p.x * dx + p.z * dz, -p.x * dz + p.z * dx, p.y, p.vx * dx + p.vz * dz, p.vy, p.yaw, p.pitch, p.onGround, p.sprinting,
                        telly.tipIndex(), plan.forward ? "W" : "", plan.back ? "S" : "", plan.left ? "A" : "", plan.right ? "D" : "", plan.jump ? "J" : "",
                        plan.click, h == null ? "-" : (int) h[0] + "," + (int) h[1] + "," + (int) h[2] + " n" + (int) h[3] + (int) h[4] + (int) h[5]));
            }
            if (plan.click) {
                double[] hit = ray(4.5);
                if (hit != null && telly.acceptHit((int) hit[0], (int) hit[1], (int) hit[2], (int) hit[3], (int) hit[4], (int) hit[5])) {
                    int px = (int) hit[0] + (int) hit[3], py = (int) hit[1] + (int) hit[4], pz = (int) hit[2] + (int) hit[5];
                    r.hits++;
                    if (!world.solid(px, py, pz) && !intersectsPlayer(px, py, pz)) {
                        world.put(px, py, pz);
                        telly.clicked();
                    }
                }
            }
            physics(plan);
            double along = p.x * dx + p.z * dz;
            double lat = -p.x * dz + p.z * dx;
            r.maxLateral = Math.max(r.maxLateral, Math.abs(lat - 0.5));
            if (t > 20) {
                double v = along - lastAlong;
                speedSum += v;
                speedCount++;
                r.peakSpeed = Math.max(r.peakSpeed, v);
            }
            lastAlong = along;
            if (p.y < 62.0) {
                r.fell = true;
                r.note = "fell at tick " + t + " along " + String.format("%.2f", along);
                r.ticks = t;
                break;
            }
            for (int k = 1; k <= frames; k++) {
                long span = TurnPath.SAMPLES_PER_TICK;
                long at = (long) t * span + (k == frames ? span : (long) (span * (k - 0.5 + (jitter.nextDouble() - 0.5) * 0.6) / frames));
                float[] cam = telly.camera(at);
                if (quantum > 0) {
                    float dy = cam[0] - p.yaw, dp = cam[1] - p.pitch;
                    p.yaw += quantum * (float) (long) (dy / quantum);
                    p.pitch = Math.max(-90, Math.min(90, p.pitch + quantum * (float) (long) (dp / quantum)));
                } else {
                    p.yaw = cam[0];
                    p.pitch = Math.max(-90, Math.min(90, cam[1]));
                }
            }
            r.ticks = t + 1;
            r.distance = along - startAlong;
            if (r.distance >= length) {
                break;
            }
        }
        r.jumps = telly.jumps;
        r.restarts = telly.restarts;
        r.placements = telly.placements;
        r.meanSpeed = speedCount == 0 ? 0 : speedSum / speedCount;
        return r;
    }

    void fill(TellyBridge.Body b) {
        b.x = p.x; b.y = p.y; b.z = p.z; b.vx = p.vx; b.vy = p.vy; b.vz = p.vz;
        b.onGround = p.onGround; b.yaw = p.yaw; b.pitch = p.pitch;
    }

    public static void main(String[] args) {
        if (args.length > 0 && args[0].equals("trace")) {
            trace = true;
            int dir = args.length > 1 ? Integer.parseInt(args[1]) : 0;
            int seed = args.length > 2 ? Integer.parseInt(args[2]) : 0;
            int delay = args.length > 3 ? Integer.parseInt(args[3]) : 1;
            boolean st = args.length > 4;
            Random pick = new Random(seed * 31L + dir);
            float yawOffset = st ? (pick.nextFloat() - 0.5f) * 50.0f : (seed - 2.5f) * 4.0f;
            double lateralOffset = st ? (pick.nextDouble() - 0.5) * 0.4 : (seed % 3 - 1) * 0.12;
            double startA = st ? -6.0 + pick.nextDouble() * 5.4 : -3.5 + (seed % 2) * 1.5;
            System.out.println("yawOffset " + yawOffset + " lateral " + lateralOffset + " startA " + startA);
            Result r = new TellySim().run(dir, yawOffset, lateralOffset, startA, delay, 1.0f, 55.0f, 0, 1000 + seed * 17 + dir, 40);
            System.out.println(r.note + " dist " + r.distance);
            return;
        }
        int bad = 0, total = 0;
        double speedSum = 0;
        int speedN = 0;
        double worstLateral = 0;
        boolean stress = args.length > 0 && args[0].equals("stress");
        int[] delays = stress ? new int[]{1, 2} : new int[]{1, 2};
        int seeds = stress ? 40 : 6;
        int[] frameSets = stress ? new int[]{1, 2, 4, 8, 16} : new int[]{4};
        if (args.length > 1 && args[0].equals("stress")) {
            quantum = Float.parseFloat(args[1]);
        }
        for (int dir = 0; dir < 4; dir++) {
            for (int delay : delays) {
              for (int fr : frameSets) {
                frames = fr;
                for (int seed = 0; seed < seeds; seed++) {
                    Random pick = new Random(seed * 31L + dir);
                    float yawOffset = stress ? (pick.nextFloat() - 0.5f) * 50.0f : (seed - 2.5f) * 4.0f;
                    double lateralOffset = stress ? (pick.nextDouble() - 0.5) * 0.4 : (seed % 3 - 1) * 0.12;
                    double startA = stress ? -6.0 + pick.nextDouble() * (Boolean.getBoolean("edge") ? 5.9 : 5.4) : -3.5 + (seed % 2) * 1.5;
                    Result r = new TellySim().run(dir, yawOffset, lateralOffset, startA, delay, Float.parseFloat(System.getProperty("var", "1")), Float.parseFloat(System.getProperty("stiff", "55")), Integer.getInteger("margin", 0), 1000 + seed * 17 + dir, 40);
                    total++;
                    boolean ok = !r.fell && r.distance >= 40;
                    if (!ok) bad++;
                    if (ok) {
                        speedSum += r.meanSpeed * 20.0;
                        speedN++;
                    }
                    worstLateral = Math.max(worstLateral, r.maxLateral);
                    if (!ok || args.length > 0) {
                        System.out.println("dir " + dir + " frames " + fr + " delay " + delay + " seed " + seed + (ok ? " ok " : " FAIL ") + r.note
                                + String.format(" dist %.1f ticks %d jumps %d restarts %d placed %d/%d lateral %.2f speed %.2f b/s",
                                r.distance, r.ticks, r.jumps, r.restarts, r.placements, r.hits, r.maxLateral, r.meanSpeed * 20.0));
                    }
                }
              }
            }
        }
        System.out.println(String.format("TellySim: %d/%d runs bridged 40 blocks; mean speed %.2f blocks/s; worst lateral drift %.2f",
                total - bad, total, speedN == 0 ? 0 : speedSum / speedN, worstLateral));
        if (bad > 0) {
            System.out.println("TellySim FAILED");
            System.exit(1);
        }
    }
}
