import dev.slinky.module.impl.AimSpring;

/** The Clutch camera spring: no overshoot from rest, reaches the target, and speed stays continuous when the target jumps. */
public class SpringCheck {
    public static void main(String[] a) {
        int bad = 0;
        for (float omega : new float[]{8f, 14f, 30f, 44f}) for (float dt : new float[]{1f / 30, 1f / 60, 1f / 144, 1f / 240}) {
            AimSpring sp = new AimSpring();
            float cur = 0f, target = 30f, maxOver = 0f;
            for (int n = 0; n < (int) (3f / dt); n++) { cur += sp.step(target - cur, 0f, omega, dt)[0]; maxOver = Math.max(maxOver, cur - target); }
            if (maxOver > 0.001f || Math.abs(target - cur) > 0.05f) { bad++; System.out.println("omega " + omega + " dt " + dt + " overshoot " + maxOver + " left " + (target - cur)); }
            // target jump mid-move: speed must not change by more than the spring law allows in one frame
            sp = new AimSpring(); cur = 0f; target = 30f; float prevV = 0f;
            for (int n = 0; n < (int) (1f / dt); n++) {
                if (n == (int) (0.2f / dt)) target += 10f;
                float err = target - cur; cur += sp.step(err, 0f, omega, dt)[0]; float v = sp.speedYaw();
                float allowed = (omega * omega * Math.abs(err) + 2 * omega * Math.abs(prevV)) * dt * 1.5f + 1f;
                if (Math.abs(v - prevV) > allowed) { bad++; System.out.println("speed jump omega " + omega + " dt " + dt + " dv " + (v - prevV) + " allowed " + allowed); }
                prevV = v;
            }
        }
        // settle time for the default clutch spring (aim_speed 30, acceleration 0.5): omega = (8 + 6) * 1.0
        AimSpring sp = new AimSpring(); float cur = 0, dt = 1f / 144; int n = 0;
        while (Math.abs(30 - cur) > 0.5f && n < 1000) { cur += sp.step(30 - cur, 0f, 14f, dt)[0]; n++; }
        System.out.println("bad=" + bad + "  30 degrees within 0.5 after " + (n * dt) + " s at omega 14");
    }
}
