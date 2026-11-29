import dev.slinky.module.impl.HitSelectModule;

/** Local-time mode: an attack inside the ten ticks after the previous one must restart the counter. */
public class HitSelectCheck {
    static int ticks, attacker, tgt = 7;
    public static void main(String[] a) {
        HitSelectModule.Input in = (HitSelectModule.Input) java.lang.reflect.Proxy.newProxyInstance(HitSelectCheck.class.getClassLoader(), new Class[]{HitSelectModule.Input.class}, (p, m, args) -> {
            switch (m.getName()) {
                case "target": return true;
                case "targetId": return tgt;
                case "ticks": return ticks;
                case "attackerTime": return attacker;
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
        System.out.println("bad=" + bad + " historyAfter=" + s.targetHistory);
    }
}
