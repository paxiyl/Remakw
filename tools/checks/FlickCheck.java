import dev.slinky.module.impl.FlickPath;
import java.util.*;

/** Simulates Auto Style flicks at 144 fps with a moving enemy: must end on the enemy, with no jumps in velocity. */
public class FlickCheck {
    static float wrap(float a) { a %= 360f; if (a >= 180f) a -= 360f; else if (a < -180f) a += 360f; return a; }
    public static void main(String[] x) {
        Random r = new Random(4); int bad = 0; float maxSpeed = 0, maxAccel = 0;
        for (int n = 0; n < 4000; n++) {
            float start = (r.nextFloat() - 0.5f) * 720, startP = (r.nextFloat() - 0.5f) * 120;
            float tgt0 = (r.nextFloat() - 0.5f) * 720, tgtP0 = (r.nextFloat() - 0.5f) * 100;
            float vYaw = (r.nextFloat() - 0.5f) * 90, vPitch = (r.nextFloat() - 0.5f) * 20; // enemy drift, degrees per second
            int style = r.nextInt(4); float sign = r.nextBoolean() ? 1 : -1;
            float travelYaw = wrap(tgt0 - start), travelPitch = tgtP0 - startP, ay = 0, ap = 0;
            if (style == 0) ay = sign * (70 + r.nextFloat() * 40); else if (style == 1) ap = (startP > 0 ? -1 : 1) * (30 + r.nextFloat() * 20); else if (style == 2) ay = sign * 180; else travelYaw += sign * 360;
            float dur = FlickPath.durationFor(FlickPath.length(travelYaw, travelPitch, ay, ap), 1.0f);
            FlickPath p = new FlickPath(travelYaw, travelPitch, ay, ap, dur);
            float yaw = start, pitch = startP, appliedY = 0, appliedP = 0, t = 0, dt = 1f / 144f, prevVy = 0, prevVp = 0;
            while (t < dur) {
                t = Math.min(dur, t + dt); float s = t / dur;
                float tgtYaw = tgt0 + vYaw * t, tgtP = tgtP0 + vPitch * t;
                float cy = p.yaw(s, wrap(tgtYaw - tgt0)), cp = p.pitch(s, tgtP - tgtP0);
                float dy = cy - appliedY, dp = cp - appliedP; appliedY = cy; appliedP = cp;
                yaw += dy; pitch += dp;
                float vy = dy / dt; float acc = Math.abs(vy - prevVy) / dt; prevVy = vy;
                maxSpeed = Math.max(maxSpeed, Math.abs(vy)); if (t > 2 * dt && t < dur - 2 * dt) maxAccel = Math.max(maxAccel, acc);
            }
            float errY = Math.abs(wrap(tgt0 + vYaw * dur - yaw)), errP = Math.abs((tgtP0 + vPitch * dur) - pitch);
            if (errY > 0.01f || errP > 0.01f) { if (bad++ < 5) System.out.println("missed: style " + style + " errYaw=" + errY + " errPitch=" + errP); }
            if (dur < 0.05f || dur > 2.5f) { bad++; System.out.println("odd duration " + dur); }
        }
        System.out.println("typical durations at speed 1.6: side=" + FlickPath.durationFor(FlickPath.length(60, 5, 90, 0), 1.6f) + " s, 180=" + FlickPath.durationFor(FlickPath.length(60, 5, 180, 0), 1.6f) + " s, 360=" + FlickPath.durationFor(FlickPath.length(420, 5, 0, 0), 1.6f) + " s");
        System.out.println("bad=" + bad + " maxSpeed(deg/s)=" + (int) maxSpeed + " maxAccel(deg/s^2)=" + (int) maxAccel);
    }
}
