import dev.slinky.module.impl.HumanAim;

/** Shape of the Clutch camera move: smooth start, one early peak, tiny overshoot, quick settle, no jump when the target moves. */
public class HumanAimCheck {
    public static void main(String[] a) {
        int bad = 0;
        for (float dt : new float[]{1f / 60, 1f / 144, 1f / 240}) for (float omega : new float[]{10f, 14f, 24f}) {
            HumanAim m = new HumanAim();
            float yaw = 0f, pitch = 0f, ty = 40f, tp = 25f, peak = 0f, peakT = 0f, over = 0f, t = 0f, firstMove = -1f, settle = -1f, prevV = 0f, maxJerk = 0f;
            int startFrames = 0;
            for (int n = 0; n < (int) (2.5f / dt); n++, t += dt) {
                float[] d = m.step(yaw, pitch, ty, tp, omega, dt, 0.08f);
                yaw += d[0]; pitch += d[1];
                float v = Math.abs(m.speedYaw());
                if (v > peak) { peak = v; peakT = t; }
                if (firstMove < 0 && Math.abs(d[0]) > 0) firstMove = t;
                over = Math.max(over, Math.max(yaw - ty, pitch - tp));
                if (settle < 0 && Math.abs(ty - yaw) < 0.5f && Math.abs(tp - pitch) < 0.5f) settle = t;
                if (n > 0) maxJerk = Math.max(maxJerk, Math.abs(v - prevV) / dt);
                prevV = v;
            }
            float overPct = over / 40f * 100f;
            if (overPct > 4f) { bad++; System.out.println("overshoot " + overPct + "% omega " + omega + " dt " + dt); }
            if (settle < 0 || settle > 0.9f) { bad++; System.out.println("slow settle " + settle + " omega " + omega); }
            if (firstMove < 0.04f || firstMove > 0.14f) { bad++; System.out.println("reaction " + firstMove); }
            if (peakT - firstMove > (settle - firstMove) * 0.6f) { bad++; System.out.println("peak late " + peakT + " first " + firstMove + " settle " + settle); }
            // smooth start: speed one frame after the move began must be tiny compared with the peak
            HumanAim s = new HumanAim(); float y = 0, p = 0; int k = 0; float v1 = 0;
            for (; k < 80; k++) { float[] d = s.step(y, p, 40f, 25f, omega, dt, 0.08f); y += d[0]; p += d[1]; if (d[0] != 0) { v1 = Math.abs(s.speedYaw()); break; } }
            if (v1 > peak * (dt > 1f / 100 ? 0.4f : 0.12f)) { bad++; System.out.println("abrupt start " + v1 + " peak " + peak + " dt " + dt + " omega " + omega); }
            // target jump of 12 degrees mid-move: speed stays continuous
            HumanAim j = new HumanAim(); y = 0; p = 0; float ty2 = 30f, pv = 0, worst = 0;
            for (int n = 0; n < (int) (1.2f / dt); n++) {
                if (n == (int) (0.25f / dt)) ty2 += 12f;
                float[] d = j.step(y, p, ty2, 0f, omega, dt, 0.08f); y += d[0];
                float v = j.speedYaw(); worst = Math.max(worst, Math.abs(v - pv) / dt); pv = v;
            }
            if (worst > omega * omega * 45f) { bad++; System.out.println("speed jump on retarget, accel " + worst); }
        }
        // jitter in the aimed point below one degree never reaches the camera once the move is done
        HumanAim h = new HumanAim(); float y = 0, p = 0; java.util.Random r = new java.util.Random(1);
        for (int n = 0; n < 600; n++) { float[] d = h.step(y, p, 20f + (r.nextFloat() - 0.5f) * 0.9f, 10f + (r.nextFloat() - 0.5f) * 0.9f, 14f, 1f / 144, 0.08f); y += d[0]; p += d[1]; }
        float yEnd = y, pEnd = p; float travel = 0;
        for (int n = 0; n < 144; n++) { float[] d = h.step(y, p, 20f + (r.nextFloat() - 0.5f) * 0.9f, 10f + (r.nextFloat() - 0.5f) * 0.9f, 14f, 1f / 144, 0.08f); y += d[0]; p += d[1]; travel += Math.abs(d[0]) + Math.abs(d[1]); }
        if (travel > 0.5f) { bad++; System.out.println("camera follows jitter, travel " + travel); }
        System.out.println("bad=" + bad);
    }
}
