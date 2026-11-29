import dev.slinky.module.impl.ClutchModule;

/** Clutch planning helpers: displacement prediction follows vanilla air physics, the plan reaches further when the player is faster. */
public class ClutchPlanCheck {
    public static void main(String[] a) {
        int bad = 0;
        // vanilla step: move by the motion, then horizontal drag 0.91 and vertical (vy - 0.08) * 0.98
        double[] v = {-0.28, 0.1, 0.12}; double x = 0, y = 0, z = 0, vx = v[0], vy = v[1], vz = v[2];
        for (int t = 1; t <= 6; t++) {
            x += vx; y += vy; z += vz; vx *= 0.91; vz *= 0.91; vy = (vy - 0.08) * 0.98;
            double[] p = ClutchModule.State.predict(v, t);
            if (Math.abs(p[0] - x) > 1e-9 || Math.abs(p[1] - y) > 1e-9 || Math.abs(p[2] - z) > 1e-9) { bad++; System.out.println("predict differs at tick " + t); }
        }
        int slow = ClutchModule.State.lead(new double[]{0.03, 0, 0}), mid = ClutchModule.State.lead(new double[]{0.2, 0, 0}), fast = ClutchModule.State.lead(new double[]{0.4, 0, 0});
        if (!(slow <= mid && mid <= fast) || slow < 2 || fast > 5 || slow == fast) { bad++; System.out.println("lead " + slow + " " + mid + " " + fast); }
        System.out.println("bad=" + bad + "  lead ticks at 0.03/0.2/0.4 blocks per tick: " + slow + "/" + mid + "/" + fast);
    }
}
