import dev.slinky.module.impl.MultiPointScanner;
import java.util.Random;

/** Multipoint with occlusion: the aim lands on the part of the body that can be seen, and never hops between points. */
public class MultiPointCheck {
    /** Segment from the eye to the point against one wall box (slab test). */
    static MultiPointScanner.Sight wall(final double[] w) {
        return (ex, ey, ez, x, y, z) -> {
            if (w == null) return true;
            double[] o = {ex, ey, ez}, d = {x - ex, y - ey, z - ez};
            double t0 = 0, t1 = 1;
            for (int a = 0; a < 3; a++) {
                double lo = w[a], hi = w[a + 3];
                if (Math.abs(d[a]) < 1e-12) { if (o[a] < lo || o[a] > hi) return true; continue; }
                double ta = (lo - o[a]) / d[a], tb = (hi - o[a]) / d[a];
                if (ta > tb) { double t = ta; ta = tb; tb = t; }
                t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
                if (t0 > t1) return true;
            }
            return false; // the segment passes through the wall
        };
    }

    static final double[] EYE = {0, 1.62, 0};
    static final double[] BOX = {-0.3, 0, 3.7, 0.3, 1.8, 4.3};

    static boolean insideBox(double[] p, double[] b) {
        double m = MultiPointScanner.INSET - 1e-9;
        return p[0] >= b[0] + m && p[0] <= b[3] - m && p[1] >= b[1] + m && p[1] <= b[4] - m && p[2] >= b[2] + m && p[2] <= b[5] - m;
    }

    public static void main(String[] args) {
        int bad = 0;
        // 1. nothing in the way: aims at the preferred point (chest), the whole body counts as visible
        MultiPointScanner s = new MultiPointScanner();
        s.scan(EYE, BOX, 0, 1.1, 4.0, 0, 0, 0, 0, 1.0, 0, wall(null));
        if (!s.found || s.visibleCells != MultiPointScanner.COLS * MultiPointScanner.ROWS || Math.abs(s.y - 1.1) > 0.15 || Math.abs(s.x) > 0.15) { bad++; System.out.printf("open: found=%b cells=%d at %.2f %.2f %.2f%n", s.found, s.visibleCells, s.x, s.y, s.z); }

        // 2. a wall hides the whole body except a 6 cm strip on the right: the aim goes into the strip
        s.reset();
        double[] strip = {-2, -1, 2, 0.10, 3, 2.5}; // hides everything with x < 0.2 at the target
        s.scan(EYE, BOX, 0, 1.1, 4.0, 0, 0, 0, 0, 1.0, 0, wall(strip));
        if (!s.found || s.x < 0.2 - 0.001) { bad++; System.out.printf("strip: found=%b x=%.3f (needs to be right of the wall edge)%n", s.found, s.x); }
        if (s.found && !wall(strip).clear(EYE[0], EYE[1], EYE[2], s.x, s.y, s.z)) { bad++; System.out.println("strip: the chosen point is not in line of sight"); }

        // 3. only the head sticks out above a low wall: the aim goes to the head, not the chest
        s.reset();
        double[] low = {-2, -1, 2, 2, 1.45, 2.5};
        s.scan(EYE, BOX, 0, 1.1, 4.0, 0, 0, 0, 0, 1.0, 0, wall(low));
        if (!s.found || s.y < 1.45 * 1.0 + 0.0) { bad++; System.out.printf("head: found=%b y=%.2f%n", s.found, s.y); }

        // 4. fully hidden: nothing found without hold; with hold the last point is kept for exactly that many ticks and follows the target
        s.reset();
        double[] full = {-3, -1, 2, 3, 4, 2.5};
        s.scan(EYE, BOX, 0, 1.1, 4.0, 0, 0, 0, 0, 1.0, 3, wall(null));
        double lastX = s.x, lastZ = s.z;
        int kept = 0;
        for (int n = 0; n < 8; n++) {
            double[] moved = {BOX[0] + 0.1 * (n + 1), BOX[1], BOX[2], BOX[3] + 0.1 * (n + 1), BOX[4], BOX[5]};
            s.scan(EYE, moved, 0.1 * (n + 1), 1.1, 4.0, 0, 0, 0, 0, 1.0, 3, wall(full));
            if (s.found) { kept++; if (!s.held) { bad++; System.out.println("hold: found but not marked held"); } }
        }
        if (kept != 3) { bad++; System.out.println("hold kept " + kept + " ticks, wanted 3"); }
        s.reset();
        s.scan(EYE, BOX, 0, 1.1, 4.0, 0, 0, 0, 0, 1.0, 0, wall(null));
        s.scan(EYE, BOX, 0, 1.1, 4.0, 0, 0, 0, 0, 1.0, 0, wall(full));
        if (s.found) { bad++; System.out.println("hold 0 still found a point behind a full wall"); }

        // 5. property check: over random walls, every point returned is inside the hitbox and in line of sight
        Random rnd = new Random(42);
        int found = 0, checked = 0;
        for (int n = 0; n < 4000; n++) {
            double ex = rnd.nextDouble() * 6 - 3, ez = -rnd.nextDouble() * 2;
            double[] eye = {ex, 1.62, ez};
            double bx = rnd.nextDouble() * 6 - 3, bz = 2 + rnd.nextDouble() * 4;
            double[] box = {bx - 0.3, 0, bz - 0.3, bx + 0.3, 1.8, bz + 0.3};
            double wx = (eye[0] + bx) / 2 + rnd.nextDouble() - 0.5, wz = (eye[2] + bz) / 2 + rnd.nextDouble() - 0.5;
            double[] w = {wx - rnd.nextDouble() * 1.5, -1, wz - 0.2, wx + rnd.nextDouble() * 1.5, rnd.nextDouble() * 3.5, wz + 0.2};
            MultiPointScanner t = new MultiPointScanner();
            boolean ok = t.scan(eye, box, bx, 1.1, bz, rnd.nextDouble() * 360 - 180, rnd.nextDouble() * 60 - 30, rnd.nextDouble() * 2 - 1, rnd.nextDouble() * 2 - 1, 0.5, 0, wall(w));
            checked++;
            if (ok) {
                found++;
                if (!insideBox(new double[]{t.x, t.y, t.z}, box)) { bad++; System.out.printf("outside hitbox: %.3f %.3f %.3f box %s%n", t.x, t.y, t.z, java.util.Arrays.toString(box)); break; }
                if (!wall(w).clear(eye[0], eye[1], eye[2], t.x, t.y, t.z)) { bad++; System.out.println("point not in line of sight"); break; }
            } else if (t.visibleCells != 0) { bad++; System.out.println("not found with visible cells " + t.visibleCells); break; }
        }

        // 6. stability: the visible area changes size and moves every tick; the aim point may only jump when the point it
        //    was on has gone out of sight (a wall edge sweeping over it), never while it could simply have stayed
        MultiPointScanner h = new MultiPointScanner();
        double prevX = 0, prevY = 0, prevZ = 0, maxHop = 0;
        int unforced = 0, forced = 0;
        for (int n = 0; n < 600; n++) {
            double edge = 0.06 + 0.05 * Math.sin(n * 0.25) + 0.02 * (rnd.nextDouble() - 0.5);
            double[] w = {-2, -1, 2, edge, 1.6, 2.5};
            MultiPointScanner.Sight sight = wall(w);
            h.scan(EYE, BOX, 0, 1.1, 4.0, 0, 0, 0, 0, 0.5, 0, sight);
            if (n > 0 && h.found) {
                double hop = Math.hypot(h.x - prevX, h.y - prevY);
                if (hop > MultiPointScanner.MAX_STEP + 0.01) {
                    if (sight.clear(EYE[0], EYE[1], EYE[2], prevX, prevY, prevZ)) { unforced++; if (unforced <= 4) System.out.printf("  unforced hop at tick %d edge %.3f: %.3f,%.3f -> %.3f,%.3f cells %d%n", n, edge, prevX, prevY, h.x, h.y, h.visibleCells); } else forced++;
                }
                maxHop = Math.max(maxHop, hop);
            }
            prevX = h.x; prevY = h.y; prevZ = h.z;
        }
        if (unforced > 0) { bad++; System.out.println(unforced + " hops of more than the step cap while the old point was still in sight"); }
        // 7. no staircase: with the whole body in view the aim follows the preferred point continuously
        MultiPointScanner c = new MultiPointScanner();
        double lastY = 0, worstStep = 0;
        for (int n = 0; n <= 80; n++) {
            double py = 0.9 + n * 0.01;
            c.scan(EYE, BOX, 0.02 + n * 0.001, py, 4.0, 0, 0, 0, 0, 1.0, 0, wall(null));
            if (Math.abs(c.y - py) > 1e-6) { bad++; System.out.printf("open body: aim y %.4f, preferred %.4f%n", c.y, py); break; }
            if (n > 0) worstStep = Math.max(worstStep, Math.abs(c.y - lastY));
            lastY = c.y;
        }
        if (worstStep > 0.0101) { bad++; System.out.println("aim point steps by " + worstStep + " while the preferred point moves 0.01"); }
        System.out.printf("bad=%d  random walls: %d/%d with a visible point, largest hop %.2f blocks (%d forced by cover, %d unforced)%n", bad, found, checked, maxHop, forced, unforced);
    }
}
