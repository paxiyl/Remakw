import dev.slinky.module.impl.ClutchModule;
import net.minecraft.util.BlockPos;
import net.minecraft.util.EnumFacing;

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
        // dynamic speed: higher the sooner the feet drop below the top of the support block
        float calm = ClutchModule.State.urgency(80.0, 70.0, 0.0), soon = ClutchModule.State.urgency(72.0, 70.0, -0.4), now = ClutchModule.State.urgency(70.5, 70.0, -0.6), rising = ClutchModule.State.urgency(75.0, 70.0, 0.4);
        if (!(calm < soon && soon <= now) || now < 0.99f || rising > 0.01f || calm > 0.01f) { bad++; System.out.println("urgency calm/soon/now/rising " + calm + " " + soon + " " + now + " " + rising); }
        // a click that puts the block into the planned cell counts, whichever face does it
        int[] cell = ClutchModule.State.cellOf(10, 64, 10, new double[]{10.4, 65.0, 10.6});          // top face of (10,64,10) -> cell above
        if (cell[0] != 10 || cell[1] != 65 || cell[2] != 10) { bad++; System.out.println("cellOf top " + java.util.Arrays.toString(cell)); }
        cell = ClutchModule.State.cellOf(10, 64, 10, new double[]{11.0, 64.6, 10.3});               // east face -> cell to the east
        if (cell[0] != 11 || cell[1] != 64 || cell[2] != 10) { bad++; System.out.println("cellOf east " + java.util.Arrays.toString(cell)); }
        // chosen: support (10,64,10) east face -> cell (11,64,10). The block at (11,63,10) top face puts a block into the same cell.
        if (!ClutchModule.State.accepts(new BlockPos(11, 63, 10), EnumFacing.UP, 10, 64, 10, false, true, 11, 64, 10)) { bad++; System.out.println("same cell from another block was refused"); }
        if (ClutchModule.State.accepts(new BlockPos(12, 63, 10), EnumFacing.UP, 10, 64, 10, false, true, 11, 64, 10)) { bad++; System.out.println("a different cell was accepted"); }
        if (!ClutchModule.State.accepts(new BlockPos(10, 64, 10), EnumFacing.EAST, 10, 64, 10, false, false, 0, 0, 0)) { bad++; System.out.println("the chosen face itself must still be accepted"); }
        System.out.println("bad=" + bad + "  lead ticks at 0.03/0.2/0.4 blocks per tick: " + slow + "/" + mid + "/" + fast);
    }
}
