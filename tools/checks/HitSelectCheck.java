import dev.slinky.module.impl.HitSelectModule;

/** Local-time mode: an attack inside the ten ticks after the previous one must restart the counter. */
public class HitSelectCheck {
    static int ticks, attacker, tgt = 7, resistance, ping;
    public static void main(String[] a) {
        HitSelectModule.Input in = (HitSelectModule.Input) java.lang.reflect.Proxy.newProxyInstance(HitSelectCheck.class.getClassLoader(), new Class[]{HitSelectModule.Input.class}, (p, m, args) -> {
            switch (m.getName()) {
                case "target": return true;
                case "targetId": return tgt;
                case "ticks": return ticks;
                case "attackerTime": return attacker;
                case "hitKind": return 2;
                case "hitEntity": case "hasHit": return true;
                case "targetResistance": return resistance;
                case "pingTicks": return ping;
                default: return m.getReturnType() == boolean.class ? (Object) false : (m.getReturnType() == int.class ? (Object) 0 : (Object) 0.0f);
            }
        });
        HitSelectModule.State s = new HitSelectModule.State();
        int bad = 0;
        for (ticks = 1; ticks <= 40; ++ticks) {
            if (ticks == 5 || ticks == 12) attacker = ticks; // two attacks, 7 ticks apart
            s.history(in, false);
            if ((ticks == 5 || ticks == 12) && s.targetHistory != 0) { bad++; System.out.println("attack at tick " + ticks + " did not reset history: " + s.targetHistory); }
        }
        // invulnerability guard: a target still in its invulnerability frames must be skipped (100%), whatever the roll says
        for (int res : new int[]{11, 15, 20}) {
            resistance = res;
            HitSelectModule.State f = new HitSelectModule.State();
            boolean cancel = f.filter(in, false, 0, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, false, 10, dev.slinky.client.rotation.RecoveredRandom.SHARED);
            if (!cancel) { bad++; System.out.println("resistance " + res + " was not cancelled"); }
        }
        resistance = 5;
        HitSelectModule.State g = new HitSelectModule.State();
        // Smart mode (2): attack whenever the target is vulnerable, every single time
        for (int n = 0; n < 200; n++) {
            HitSelectModule.State sm = new HitSelectModule.State();
            if (sm.filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, false, 10, dev.slinky.client.rotation.RecoveredRandom.SHARED)) { bad++; System.out.println("Smart cancelled a vulnerable target"); break; }
        }
        resistance = 14;
        if (!new HitSelectModule.State().filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, false, 10, dev.slinky.client.rotation.RecoveredRandom.SHARED)) { bad++; System.out.println("Smart attacked an invulnerable target"); }
        // ping compensation: with 2 ticks of ping the guard opens at resistance 12, not before 13
        ping = 2;
        resistance = 12;
        if (new HitSelectModule.State().filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, true, 10, dev.slinky.client.rotation.RecoveredRandom.SHARED)) { bad++; System.out.println("ping compensation did not open the guard at 12"); }
        resistance = 13;
        if (!new HitSelectModule.State().filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, true, 10, dev.slinky.client.rotation.RecoveredRandom.SHARED)) { bad++; System.out.println("guard did not hold at 13"); }
        resistance = 12;
        if (!new HitSelectModule.State().filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, false, 10, dev.slinky.client.rotation.RecoveredRandom.SHARED)) { bad++; System.out.println("without compensation 12 must still be held"); }
        // server hit window 5 (shortened immunity): hits allowed from resistance 15 down
        ping = 0;
        resistance = 15;
        if (new HitSelectModule.State().filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, false, 5, dev.slinky.client.rotation.RecoveredRandom.SHARED)) { bad++; System.out.println("window 5: 15 should be open"); }
        resistance = 16;
        if (!new HitSelectModule.State().filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, false, 5, dev.slinky.client.rotation.RecoveredRandom.SHARED)) { bad++; System.out.println("window 5: 16 should be held"); }
        // human error: with a rate of 100% a click goes out one or two ticks before the guard opens, never earlier
        ping = 0;
        for (int res : new int[]{12, 11}) {
            resistance = res; // guard opens at 10: 11 and 12 are the early ticks
            HitSelectModule.State st = new HitSelectModule.State();
            resistance = 20; st.filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, false, 10, 1.0f, dev.slinky.client.rotation.RecoveredRandom.SHARED);
            st.tick(in);
            resistance = res;
            boolean held = st.filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, false, 10, 1.0f, dev.slinky.client.rotation.RecoveredRandom.SHARED);
            if (res == 11 && held) { bad++; System.out.println("human error: click at 11 was held (should be one of the early clicks)"); }
        }
        resistance = 14;
        for (int n = 0; n < 50; n++) {
            HitSelectModule.State st = new HitSelectModule.State();
            resistance = 20; st.filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, false, 10, 1.0f, dev.slinky.client.rotation.RecoveredRandom.SHARED);
            st.tick(in);
            resistance = 14;
            if (!st.filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, false, 10, 1.0f, dev.slinky.client.rotation.RecoveredRandom.SHARED)) { bad++; System.out.println("human error let a click through 4 ticks early"); break; }
        }
        resistance = 11;
        int through = 0, windows = 4000;
        for (int n = 0; n < windows; n++) {
            HitSelectModule.State st = new HitSelectModule.State();
            resistance = 20; st.filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, false, 10, 0.05f, dev.slinky.client.rotation.RecoveredRandom.SHARED);
            st.tick(in);
            resistance = 11;
            if (!st.filter(in, false, 2, false, false, 0f, 0f, 0f, 0f, false, false, false, 0f, false, true, false, 10, 0.05f, dev.slinky.client.rotation.RecoveredRandom.SHARED)) through++;
        }
        if (through < windows * 0.02 || through > windows * 0.09) { bad++; System.out.println("human error 5% let " + through + " of " + windows + " windows through"); }
        System.out.println("bad=" + bad + " historyAfter=" + s.targetHistory);
    }
}
