import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.module.impl.HumanTracker;
import java.util.Random;

/**
 * Closed loop: a target strafes A/D in front of the player and reverses every 0.25-0.8 s. The Human aim has to stay on the body a
 * good part of the time, and must not run ahead of the target to the wrong side after a reversal (that is "aiming away").
 */
public class StrafeTrackCheck {
    static double[] run(float dist, float strafe) {
        double onBody = 0, err = 0, away = 0; long n = 0;
        for (int run = 0; run < 40; run++) {
            Random rnd = new Random(100 + run);
            HumanTracker tr = new HumanTracker(new RecoveredRandom(rnd.nextInt() | 1, rnd.nextInt(), rnd.nextInt(), rnd.nextInt()));
            float dt = 1f / 144, yaw = 0, pitch = 0;
            double x = 0, vx = strafe, t = 0, nextReverse = 0.3 + rnd.nextDouble() * 0.5;
            for (int k = 0; k < 144 * 12; k++, t += dt) {
                if (t > nextReverse) { vx = -vx; nextReverse = t + 0.25 + rnd.nextDouble() * 0.55; }
                x = Math.max(-2.5, Math.min(2.5, x + vx * dt));
                if (Math.abs(x) >= 2.5) vx = -Math.signum(x) * Math.abs(vx);
                double ty = Math.toDegrees(Math.atan2(x, dist)), tp = Math.toDegrees(Math.atan2(0.5, dist));
                float[] d = tr.step(yaw, pitch, (float) ty, (float) tp, dt, 1f, 0.85f, 1f);
                yaw += d[0]; pitch += d[1];
                if (t < 1.0) continue;
                double half = Math.toDegrees(Math.atan2(0.3, Math.hypot(dist, x)));
                double e = yaw - ty;
                n++; err += Math.abs(e);
                if (Math.abs(e) < half) onBody++;
                if (Math.abs(e) > half && Math.signum(e) == Math.signum(vx)) away++;
            }
        }
        return new double[]{100 * onBody / n, err / n, 100 * away / n};
    }

    public static void main(String[] a) {
        int bad = 0;
        double[] hard = run(2.5f, 4.3f), slow = run(2.5f, 2.5f), far = run(3.5f, 4.3f);
        if (hard[0] < 45 || hard[1] > 9 || hard[2] > 4) { bad++; System.out.printf("hard strafe at 2.5 blocks: on body %.0f%% error %.1f ahead %.0f%%%n", hard[0], hard[1], hard[2]); }
        if (slow[0] < 65 || slow[1] > 5) { bad++; System.out.printf("slow strafe: on body %.0f%% error %.1f%n", slow[0], slow[1]); }
        if (far[0] < 45 || far[2] > 4) { bad++; System.out.printf("strafe at 3.5 blocks: on body %.0f%% ahead %.0f%%%n", far[0], far[2]); }
        System.out.printf("bad=%d  4.3 m/s at 2.5 blocks: on body %.0f%%, error %.1f deg, wrong-side %.0f%% | 2.5 m/s: %.0f%%, %.1f deg | 3.5 blocks: %.0f%%, %.1f deg%n", bad, hard[0], hard[1], hard[2], slow[0], slow[1], far[0], far[1]);
    }
}
