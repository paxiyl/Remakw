package dev.slinky.module.impl;

/**
 * Picks the aim point on a partly hidden target, the way a person looks at a player half behind a wall: find which parts
 * of the body can be seen at all, then aim at the middle of the part that is closest to where one would normally aim.
 *
 * <p>The body is sampled on a grid across its silhouette as seen from the eye ({@link #COLS} x {@link #ROWS} points inside the
 * hitbox, inset by {@link #INSET} so every point is a real hit). Each point gets a line-of-sight test against the world.
 * Among the visible points the cheapest wins, where the cost is the distance to the preferred point (the setting-driven
 * anchor), how far the crosshair has to travel, and how close the point is to the edge of the visible area (a point on the
 * edge of a doorway flickers between visible and hidden, a point in the middle does not). When the visible area is a small
 * sliver, the aim goes to the middle of the sliver instead. The chosen point is kept (hysteresis) until a clearly better one
 * exists and is slid towards its new place, so the aim never hops from cell to cell.
 *
 * <p>The class is pure arithmetic: line of sight comes in through {@link Sight}, so it can be checked without the game.
 */
public final class MultiPointScanner {
    public static final int COLS = 5;
    public static final int ROWS = 9;
    /** Distance the points keep from the hitbox surface; the server tests the hit against the box, an edge point is a coin toss. */
    public static final double INSET = 0.05;

    /** Line of sight from the eye to a point. */
    public interface Sight {
        boolean clear(double eyeX, double eyeY, double eyeZ, double x, double y, double z);
    }

    /** The aim point moves at most this far (blocks) per call while it slides to a new place. */
    public static final double MAX_STEP = 0.14;

    private static final double[] U = new double[COLS];
    private static final double[] V = new double[ROWS];

    static {
        for (int i = 0; i < COLS; i++) {
            U[i] = -0.9 + 1.8 * i / (COLS - 1);
        }
        for (int j = 0; j < ROWS; j++) {
            V[j] = 0.04 + 0.92 * j / (ROWS - 1);
        }
    }

    private final boolean[][] visible = new boolean[COLS][ROWS];
    private final double[][] robust = new double[COLS][ROWS];
    private final boolean[][] mark = new boolean[COLS][ROWS];

    private double fx;
    private double fz;
    private double fpx;
    private double fpz;
    private double fhw;
    private double fminX;
    private double fmaxX;
    private double fminZ;
    private double fmaxZ;

    /** World x of the silhouette column u, kept inside the hitbox (a box that is turned against the view has corners that stick out). */
    private double px(double u) {
        return Math.max(this.fminX, Math.min(this.fmaxX, this.fx + this.fpx * u * this.fhw));
    }

    private double pz(double u) {
        return Math.max(this.fminZ, Math.min(this.fmaxZ, this.fz + this.fpz * u * this.fhw));
    }

    private boolean hasChosen;
    private double chosenU;
    private double chosenV;
    private boolean hasSmooth;
    private double smoothX;
    private double smoothY;
    private double smoothZ;
    private int holdLeft;

    /** Result of the last {@link #scan}: a point in world space, valid when {@link #found}. */
    public boolean found;
    public boolean held;
    public double x;
    public double y;
    public double z;
    public int visibleCells;

    public void reset() {
        this.hasChosen = false;
        this.hasSmooth = false;
        this.holdLeft = 0;
        this.found = false;
        this.held = false;
        this.visibleCells = 0;
    }

    /** Fraction of the grid that can be seen, 0 to 1. */
    public double visibleFraction() {
        return (double) this.visibleCells / (COLS * ROWS);
    }

    /**
     * @param eye       eye position {x, y, z}
     * @param box       target hitbox {minX, minY, minZ, maxX, maxY, maxZ}, already moved to where the target is predicted to be
     * @param prefX     preferred aim point in world space (what the aim would use with the whole body in view)
     * @param prefY     the same, y
     * @param prefZ     the same, z
     * @param crossYaw  where the crosshair points now, degrees
     * @param crossPitch the same, pitch
     * @param jitterU   offset of the final point across the silhouette, in grid cells (-0.4 to 0.4 is useful)
     * @param jitterV   offset of the final point up and down, in grid cells
     * @param slide     0..1, how much of the way to a newly chosen point is covered this call (1 = jump)
     * @param hold      ticks the last point is kept when the whole target goes out of sight (0 = give up at once)
     */
    public boolean scan(double[] eye, double[] box, double prefX, double prefY, double prefZ, double crossYaw, double crossPitch,
                        double jitterU, double jitterV, double slide, int hold, Sight sight) {
        double cx = (box[0] + box[3]) * 0.5;
        double cz = (box[2] + box[5]) * 0.5;
        double height = box[4] - box[1];
        double dx = cx - eye[0];
        double dz = cz - eye[2];
        double length = Math.sqrt(dx * dx + dz * dz);
        double px = length < 1.0e-4 ? 1.0 : -dz / length;   // horizontal axis of the silhouette, across the view direction
        double pz = length < 1.0e-4 ? 0.0 : dx / length;
        double halfWidth = 0.5 * (Math.abs(px) * (box[3] - box[0]) + Math.abs(pz) * (box[5] - box[2])) - INSET;
        if (halfWidth < 0.02) {
            halfWidth = 0.02;
        }
        double span = Math.max(0.1, height - 2.0 * INSET);
        this.fx = cx;
        this.fz = cz;
        this.fpx = px;
        this.fpz = pz;
        this.fhw = halfWidth;
        this.fminX = Math.min(cx, box[0] + INSET);
        this.fmaxX = Math.max(cx, box[3] - INSET);
        this.fminZ = Math.min(cz, box[2] + INSET);
        this.fmaxZ = Math.max(cz, box[5] - INSET);

        // where the preferred point sits on the silhouette grid
        double prefU = Math.max(-1.0, Math.min(1.0, ((prefX - cx) * px + (prefZ - cz) * pz) / halfWidth));
        double prefV = Math.max(0.0, Math.min(1.0, (prefY - box[1] - INSET) / span));

        int count = 0;
        for (int i = 0; i < COLS; i++) {
            for (int j = 0; j < ROWS; j++) {
                double wx = this.px(U[i]);
                double wz = this.pz(U[i]);
                double wy = box[1] + INSET + V[j] * span;
                boolean clear = sight.clear(eye[0], eye[1], eye[2], wx, wy, wz);
                this.visible[i][j] = clear;
                if (clear) {
                    count++;
                }
            }
        }
        this.visibleCells = count;
        this.held = false;

        if (count == 0) {
            this.hasChosen = false;
            if (this.holdLeft > 0 && this.hasSmooth) {
                // the target just went behind something: keep looking where it is going to come out
                this.holdLeft--;
                this.held = true;
                this.found = true;
                this.x = cx + this.smoothX;
                this.y = box[1] + this.smoothY;
                this.z = cz + this.smoothZ;
                return true;
            }
            this.hasSmooth = false;
            this.found = false;
            return false;
        }
        this.holdLeft = Math.max(0, hold);

        for (int i = 0; i < COLS; i++) {
            for (int j = 0; j < ROWS; j++) {
                if (!this.visible[i][j]) {
                    this.robust[i][j] = 0.0;
                    continue;
                }
                int around = 0;
                int seen = 0;
                for (int a = Math.max(0, i - 1); a <= Math.min(COLS - 1, i + 1); a++) {
                    for (int b = Math.max(0, j - 1); b <= Math.min(ROWS - 1, j + 1); b++) {
                        if (a == i && b == j) {
                            continue;
                        }
                        around++;
                        if (this.visible[a][b]) {
                            seen++;
                        }
                    }
                }
                this.robust[i][j] = around == 0 ? 1.0 : (double) seen / around;
            }
        }

        double u;
        double v;
        // The preferred point itself, when it is in plain sight (its grid cell and the cells around it can be seen): aim exactly
        // there. The grid only decides between regions; it must not turn a smooth target into a staircase of aim points.
        int nearI = (int) Math.round((prefU + 0.9) / 1.8 * (COLS - 1));
        int nearJ = (int) Math.round((prefV - 0.04) / 0.92 * (ROWS - 1));
        nearI = Math.max(0, Math.min(COLS - 1, nearI));
        nearJ = Math.max(0, Math.min(ROWS - 1, nearJ));
        if (this.visible[nearI][nearJ] && this.robust[nearI][nearJ] >= 0.75
                && sight.clear(eye[0], eye[1], eye[2], this.px(prefU), box[1] + INSET + prefV * span, this.pz(prefU))) {
            u = prefU;
            v = prefV;
        } else {
            // cheapest visible cell
            int bestI = -1;
            int bestJ = -1;
            double bestCost = Double.MAX_VALUE;
            for (int i = 0; i < COLS; i++) {
                for (int j = 0; j < ROWS; j++) {
                    if (!this.visible[i][j]) {
                        continue;
                    }
                    double wx = this.px(U[i]);
                    double wz = this.pz(U[i]);
                    double wy = box[1] + INSET + V[j] * span;
                    double anchor = Math.hypot((U[i] - prefU) * halfWidth, (V[j] - prefV) * span) / 0.9;
                    double travel = 0.35 * angleTo(eye, wx, wy, wz, crossYaw, crossPitch) / 20.0;
                    double cost = anchor + travel + 0.6 * (1.0 - this.robust[i][j]);
                    if (this.hasChosen && Math.abs(U[i] - this.chosenU) < 0.3 && Math.abs(V[j] - this.chosenV) < 0.12) {
                        cost -= 0.5; // stay on the point already chosen unless another one is clearly better
                    }
                    if (cost < bestCost) {
                        bestCost = cost;
                        bestI = i;
                        bestJ = j;
                    }
                }
            }

            u = U[bestI];
            v = V[bestJ];
            // a small sliver of body: aim at the middle of the sliver
            int area = this.flood(bestI, bestJ);
            if (area <= COLS * ROWS * 0.35) {
                double sumU = 0.0;
                double sumV = 0.0;
                double weight = 0.0;
                for (int i = 0; i < COLS; i++) {
                    for (int j = 0; j < ROWS; j++) {
                        if (this.mark[i][j]) {
                            double w = 0.25 + this.robust[i][j];
                            sumU += U[i] * w;
                            sumV += V[j] * w;
                            weight += w;
                        }
                    }
                }
                double mu = sumU / weight;
                double mv = sumV / weight;
                if (sight.clear(eye[0], eye[1], eye[2], this.px(mu), box[1] + INSET + mv * span, this.pz(mu))) {
                    u = mu;
                    v = mv;
                }
            }
        }
        this.hasChosen = true;
        this.chosenU = u;
        this.chosenV = v;

        // human looseness: the point is a little off the middle, but only where the body can still be seen
        double cellU = 1.8 / (COLS - 1);
        double cellV = 0.92 / (ROWS - 1);
        double ju = clampStep(u + jitterU * cellU * 0.5);
        double jv = Math.max(0.0, Math.min(1.0, v + jitterV * cellV * 0.5));
        double tx = this.px(ju);
        double ty = box[1] + INSET + jv * span;
        double tz = this.pz(ju);
        if (!sight.clear(eye[0], eye[1], eye[2], tx, ty, tz)) {
            ju = u;
            jv = v;
            tx = this.px(u);
            ty = box[1] + INSET + v * span;
            tz = this.pz(u);
        }

        // slide towards it: the aim point never hops
        double relX = tx - cx;
        double relY = ty - box[1];
        double relZ = tz - cz;
        if (!this.hasSmooth) {
            this.smoothX = relX;
            this.smoothY = relY;
            this.smoothZ = relZ;
            this.hasSmooth = true;
        } else {
            double s = Math.max(0.05, Math.min(1.0, slide));
            double stepX = (relX - this.smoothX) * s;
            double stepY = (relY - this.smoothY) * s;
            double stepZ = (relZ - this.smoothZ) * s;
            double stepLength = Math.sqrt(stepX * stepX + stepY * stepY + stepZ * stepZ);
            if (stepLength > MAX_STEP) { // a new region is reached over a few ticks, like a hand moving to it, not in one hop
                double scale = MAX_STEP / stepLength;
                stepX *= scale;
                stepY *= scale;
                stepZ *= scale;
            }
            this.smoothX += stepX;
            this.smoothY += stepY;
            this.smoothZ += stepZ;
        }
        // The point slides between two visible regions along a short path that may cross cover for a few ticks, like a hand
        // moving the crosshair over a corner: only the place it is heading for has to be in sight (checked above).
        double ox = cx + this.smoothX;
        double oy = box[1] + this.smoothY;
        double oz = cz + this.smoothZ;
        this.found = true;
        this.x = ox;
        this.y = oy;
        this.z = oz;
        return true;
    }

    private static double clampStep(double u) {
        return Math.max(-1.0, Math.min(1.0, u));
    }

    /** Marks the connected visible area around a cell in {@link #mark} and returns its size. */
    private int flood(int startI, int startJ) {
        for (int i = 0; i < COLS; i++) {
            for (int j = 0; j < ROWS; j++) {
                this.mark[i][j] = false;
            }
        }
        int[] stack = new int[COLS * ROWS];
        int top = 0;
        stack[top++] = startI * ROWS + startJ;
        this.mark[startI][startJ] = true;
        int size = 0;
        while (top > 0) {
            int cell = stack[--top];
            int i = cell / ROWS;
            int j = cell % ROWS;
            size++;
            for (int a = Math.max(0, i - 1); a <= Math.min(COLS - 1, i + 1); a++) {
                for (int b = Math.max(0, j - 1); b <= Math.min(ROWS - 1, j + 1); b++) {
                    if (this.visible[a][b] && !this.mark[a][b]) {
                        this.mark[a][b] = true;
                        stack[top++] = a * ROWS + b;
                    }
                }
            }
        }
        return size;
    }

    private static double angleTo(double[] eye, double wx, double wy, double wz, double crossYaw, double crossPitch) {
        double x = wx - eye[0];
        double y = wy - eye[1];
        double z = wz - eye[2];
        double yaw = Math.toDegrees(Math.atan2(z, x)) - 90.0;
        double pitch = -Math.toDegrees(Math.atan2(y, Math.sqrt(x * x + z * z)));
        double dy = ((yaw - crossYaw) % 360.0 + 540.0) % 360.0 - 180.0;
        return Math.hypot(dy, pitch - crossPitch);
    }
}
