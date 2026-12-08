import dev.slinky.client.RecoveredMath;
import dev.slinky.client.rotation.*;
import dev.slinky.client.numeric.*;
import java.util.*;

public class MathFuzz {
    static Map<String,Integer> per = new TreeMap<>();
    static void bad(String w, String m) { int c = per.merge(w, 1, Integer::sum); if (c <= 3) System.out.println("FAIL " + w + " " + m); }
    public static void main(String[] a) {
        Random r = new Random(7);
        for (int i = 0; i < 300000; i++) {
            float v = i % 3 == 0 ? Float.intBitsToFloat(r.nextInt()) : (r.nextFloat() - 0.5f) * (i % 3 == 1 ? 10 : 1e6f);
            float c = RecoveredMath.ceiling(v), e = (float) Math.ceil(v);
            if (!(Float.floatToIntBits(c) == Float.floatToIntBits(e) || (c == e) || (Float.isNaN(c) && Float.isNaN(e)))) bad("ceiling", v + " got=" + c + " exp=" + e);
            int ti = RecoveredMath.truncateInt(v);
            if (!Float.isNaN(v) && Math.abs(v) < 2e9 && ti != (int) v) bad("truncInt", v + " " + ti);
            // wrap
            if (Math.abs(v) < 1e5) {
                float w = RotationMath.wrap(v);
                if (!(w >= -180f && w < 180f)) bad("wrap range", v + " -> " + w);
                double diff = ((double) v - w) / 360.0; if (Math.abs(diff - Math.rint(diff)) > 1e-3) bad("wrap congruent", v + " -> " + w);
            }
        }
        // movement: compare against vanilla moveFlying formula in float
        for (int i = 0; i < 100000; i++) {
            float yaw = (r.nextFloat() - 0.5f) * 720, fw = r.nextInt(3) - 1, st = r.nextInt(3) - 1, sp = 0.02f + r.nextFloat() * 0.1f;
            double[] m = RotationMath.movement(yaw, fw, st, sp);
            float s = st * 0.98f, f = fw * 0.98f; float q = s * s + f * f; double ex = 0, ez = 0;
            if (q >= 1e-4f) { q = (float) Math.sqrt(q); if (q < 1) q = 1; q = sp / q; s *= q; f *= q; float sn = (float) Math.sin(yaw * Math.PI / 180), cs = (float) Math.cos(yaw * Math.PI / 180); ex = s * cs - f * sn; ez = f * cs + s * sn; }
            if (Math.abs(m[0] - ex) > 1e-6 || Math.abs(m[1] - ez) > 1e-6) bad("movement", yaw + "," + fw + "," + st + "," + sp + " got " + Arrays.toString(m) + " exp " + ex + "," + ez);
        }
        // AimNoise continuity & zero at lattice
        float prev = AimNoise.sample(-50f);
        for (float x = -50f; x < 50f; x += 0.01f) { float v = AimNoise.sample(x); if (Math.abs(v - prev) > 0.5f) bad("noise-continuity", x + " " + prev + "->" + v); prev = v; if (Math.abs(v) > 2.5f) bad("noise-range", x + " " + v); }
        for (int k = -20; k <= 20; k++) if (Math.abs(AimNoise.sample(k)) > 1e-4) bad("noise-lattice", k + " " + AimNoise.sample(k));
        System.out.println("PER: " + per);
    }
}
