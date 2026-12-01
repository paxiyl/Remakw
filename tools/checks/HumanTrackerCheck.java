import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.module.impl.HumanTracker;
import java.util.*;

/** The Human aim: lands on a still target, trails a moving one, never teleports, and is never the same twice. */
public class HumanTrackerCheck {
    public static void main(String[] a) {
        int bad = 0;
        Random seeds = new Random(8);
        List<Float> endErrors = new ArrayList<>(); List<Float> firstMoveTimes = new ArrayList<>();
        float worstSpeed = 0, worstError = 0, meanTrack = 0; int trackRuns = 0;
        for (int run = 0; run < 60; run++) {
            HumanTracker h = new HumanTracker(new RecoveredRandom(seeds.nextInt() | 1, seeds.nextInt(), seeds.nextInt(), seeds.nextInt()));
            float dt = 1f / 144, yaw = 0, pitch = 0, t = 0, first = -1, tyaw = 40f + seeds.nextInt(100), tp = -10f + seeds.nextInt(30);
            for (int n = 0; n < 144; n++, t += dt) {
                float[] d = h.step(yaw, pitch, tyaw, tp, dt, 1f, 0.85f, 1f);
                yaw += d[0]; pitch += d[1];
                if (first < 0 && Math.abs(d[0]) + Math.abs(d[1]) > 0.5f) first = t;
                worstSpeed = Math.max(worstSpeed, Math.abs(d[0]) / dt);
            }
            endErrors.add((float) Math.hypot(tyaw - yaw, tp - pitch)); firstMoveTimes.add(first);
            // moving target: 70 deg/s with a wobble, measure the error after warm up
            h = new HumanTracker(new RecoveredRandom(seeds.nextInt() | 1, seeds.nextInt(), seeds.nextInt(), seeds.nextInt()));
            yaw = 0; pitch = 0; t = 0; double sum = 0; int cnt = 0;
            for (int n = 0; n < 144 * 5; n++, t += dt) {
                float ty = 70f * t + 6f * (float) Math.sin(t * 3), tpp = 8f * (float) Math.sin(t * 1.3);
                float[] d = h.step(yaw, pitch, ty, tpp, dt, 1f, 0.85f, 1f); yaw += d[0]; pitch += d[1];
                worstSpeed = Math.max(worstSpeed, Math.abs(d[0]) / dt);
                if (t > 1.5f) { sum += Math.hypot(ty - yaw, tpp - pitch); cnt++; }
            }
            meanTrack += (float) (sum / cnt); trackRuns++;
        }
        float maxEnd = Collections.max(endErrors), avgEnd = 0; for (float e : endErrors) avgEnd += e / endErrors.size();
        double var = 0; for (float e : endErrors) var += (e - avgEnd) * (e - avgEnd); float spread = (float) Math.sqrt(var / endErrors.size());
        float minFirst = Collections.min(firstMoveTimes), maxFirst = Collections.max(firstMoveTimes);
        meanTrack /= trackRuns;
        if (avgEnd > 1.2f || maxEnd > 4f) { bad++; System.out.println("static target: average end error " + avgEnd + " max " + maxEnd); }
        if (spread < 0.05f) { bad++; System.out.println("end errors are all alike (spread " + spread + "): no randomisation"); }
        if (minFirst < 0.06f || maxFirst > 0.4f) { bad++; System.out.println("reaction " + minFirst + ".." + maxFirst); }
        if (meanTrack > 9f || meanTrack < 0.3f) { bad++; System.out.println("tracking error " + meanTrack); }
        if (worstSpeed > 2500f) { bad++; System.out.println("too fast: " + worstSpeed + " deg/s"); }
        // noise 0 is deterministic enough to land exactly (a machine): the user can dial it down
        HumanTracker m = new HumanTracker(new RecoveredRandom(5, 6, 7, 8)); float y = 0, p = 0, dt = 1f / 144;
        for (int n = 0; n < 300; n++) { float[] d = m.step(y, p, 25f, 5f, dt, 1f, 1f, 0f); y += d[0]; p += d[1]; }
        if (Math.hypot(25 - y, 5 - p) > 0.6f) { bad++; System.out.println("noise 0 did not settle: " + Math.hypot(25 - y, 5 - p)); }
        System.out.printf("bad=%d  static: avg end error %.2f deg (spread %.2f), reaction %.0f-%.0f ms, tracking error %.1f deg at 70 deg/s, peak %.0f deg/s%n", bad, avgEnd, spread, minFirst * 1000, maxFirst * 1000, meanTrack, worstSpeed);
    }
}
