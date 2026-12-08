import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.hook.GameHooks;
import dev.slinky.config.InitialSettings;
import dev.slinky.module.CoreModules;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.augustus.*;
import dev.slinky.module.EvidenceCatalog;
import dev.slinky.module.impl.KnockbackDisplaceModule;
import dev.slinky.module.impl.PerfectHitModule;
import dev.slinky.module.impl.SmartClickingModule;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.NumberSetting;
import dev.slinky.setting.RangeSetting;
import java.lang.reflect.Field;
import java.util.*;
import java.util.zip.CRC32;
import net.minecraft.client.Minecraft;
import net.minecraft.client.entity.EntityPlayerSP;
import net.minecraft.client.multiplayer.WorldClient;
import net.minecraft.client.settings.GameSettings;
import net.minecraft.client.settings.KeyBinding;
import net.minecraft.entity.DataWatcher;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.monster.EntityBlaze;
import net.minecraft.client.entity.EntityOtherPlayerMP;
import net.minecraft.util.BlockPos;
import net.minecraft.util.MovingObjectPosition;

/**
 * Headless checks for the OpenAugustus port (PerfectHit, SmartClicking).
 *  1. helper classes against golden vectors produced by running the ORIGINAL Augustus classes on the same inputs;
 *  2. the randomised range sampler;
 *  3. both modules, driven event by event against fake Minecraft objects;
 *  4. GameHooks.clickPhase, the glue that feeds the vanilla click loop.
 */
public class AugustusPortCheck {
    static int bad = 0;
    static sun.misc.Unsafe U;
    static long now = 1_000_000L;

    static void check(boolean ok, String what) {
        if (!ok) { bad++; System.out.println("FAIL " + what); }
    }

    @SuppressWarnings("unchecked")
    static <T> T alloc(Class<T> c) throws Exception { return (T) U.allocateInstance(c); }

    static void set(Object o, Class<?> owner, String name, Object v) throws Exception {
        Field f = owner.getDeclaredField(name); f.setAccessible(true); f.set(o, v);
    }

    static void setInt(Object o, Class<?> owner, String name, int v) throws Exception {
        Field f = owner.getDeclaredField(name); f.setAccessible(true); f.setInt(o, v);
    }

    static void setDouble(Object o, Class<?> owner, String name, double v) throws Exception {
        Field f = owner.getDeclaredField(name); f.setAccessible(true); f.setDouble(o, v);
    }

    // ---- 1. helpers vs original ----
    static void helpers() {
        Random r = new Random(42);
        CRC32 acc = new CRC32();
        for (int start : new int[]{0, 7}) {
            ActionRateAccumulator x = new ActionRateAccumulator(20, start);
            for (int i = 0; i < 6000; i++) {
                int n = (i / 500) % 3 == 0 ? r.nextInt(26) : (i / 500) % 3 == 1 ? 1 + r.nextInt(3) : 7;
                int o = x.accumulate(n);
                acc.update(o); acc.update(o >> 8);
            }
        }
        check(acc.getValue() == 813938810L, "ActionRateAccumulator differs from the original: " + acc.getValue());
        CRC32 win = new CRC32();
        DoubleSampleWindow w = new DoubleSampleWindow(19), w40 = new DoubleSampleWindow(40);
        for (int i = 0; i < 3000; i++) {
            double v = r.nextInt(4) + (i % 7 == 0 ? r.nextDouble() : 0);
            w.add(v); w40.add(v * 0.25);
            long b1 = Double.doubleToLongBits(w.sum()), b2 = Double.doubleToLongBits(w40.mean());
            for (int s = 0; s < 64; s += 8) { win.update((int)(b1 >> s)); win.update((int)(b2 >> s)); }
        }
        check(win.getValue() == 466345324L, "DoubleSampleWindow differs from the original: " + win.getValue());
        CRC32 tc = new CRC32();
        TickCounter t = new TickCounter();
        for (int i = 0; i < 2000; i++) {
            if (r.nextInt(5) == 0) t.reset();
            t.increment();
            int th = r.nextInt(8);
            tc.update(t.hasReached(th) ? 1 : 0); tc.update(t.hasReached((double)th + 0.5) ? 1 : 0);
        }
        check(tc.getValue() == 3527170147L, "TickCounter differs from the original: " + tc.getValue());
        // 20 cps -> one click every tick, 10 cps -> every other tick, 5 cps -> every fourth
        for (int cps : new int[]{20, 10, 5, 1}) {
            ActionRateAccumulator a = new ActionRateAccumulator(20, 0.0);
            int total = 0;
            for (int i = 0; i < 20; i++) total += a.accumulate(cps);
            check(total == cps, "accumulator at " + cps + " cps gave " + total + " clicks in 20 ticks");
        }
    }

    // ---- 2. randomised range ----
    static void ranges() {
        RangeSetting range = new RangeSetting("r", "r", 3, 8, 0, 60);
        BooleanSetting nir = new BooleanSetting("n", "n", false);
        RandomizedRange rr = new RandomizedRange(range, nir);
        rr.sync();
        int[] hist = new int[9]; int repeats = 0, last = rr.getLastIntValue();
        for (int i = 0; i < 20000; i++) { int v = rr.nextInt(); check(v >= 3 && v <= 8, "range value out of bounds " + v); hist[v]++; if (v == last) repeats++; last = v; }
        check(repeats > 1000, "without NotInARow repeats are expected (" + repeats + ")");
        for (int v = 3; v <= 8; v++) check(hist[v] > 2200, "value " + v + " drawn too rarely: " + hist[v]);
        nir.set(true);
        repeats = 0; last = rr.getLastIntValue();
        for (int i = 0; i < 20000; i++) { int v = rr.nextInt(); if (v == last) repeats++; last = v; }
        check(repeats == 0, "NotInARow still repeated " + repeats + " times");
        for (int i = 0; i < 2000; i++) { int v = rr.nextSecureInt(); check(v >= 3 && v <= 8, "secure value out of bounds " + v); }
        range.set(new RangeSetting.Value(20, 20)); rr.sync();
        check(rr.getLastIntValue() == 20, "range change must re-roll immediately, got " + rr.getLastIntValue());
        int before = rr.getLastIntValue(); rr.sync();
        check(rr.getLastIntValue() == before, "unchanged range must not re-roll");
        range.set(new RangeSetting.Value(7, 7)); nir.set(true); rr.sync();
        for (int i = 0; i < 50; i++) check(rr.nextInt() == 7, "collapsed range must always give its value (NotInARow must not loop forever)");
    }

    /** Only allocated (constructor never runs); pins the eye height because the test jar leaves inherited calls unresolved. */
    static class FakeSP extends EntityPlayerSP {
        FakeSP() { super(null, null, null, null); }
        @Override public float func_70047_e() { return 1.62f; }
    }

    // ---- fixtures ----
    static Minecraft mc; static EntityPlayerSP me; static ClientContext ctx; static KeyBinding attack;
    static ModuleManager mm; static PerfectHitModule perfect; static SmartClickingModule smart;
    static EntityOtherPlayerMP enemy; static EntityBlaze blaze;

    static void world() throws Exception {
        Clock.source = () -> now;   // before the modules exist: their timers start at the fake time
        mc = alloc(Minecraft.class);
        GameSettings gs = alloc(GameSettings.class);
        attack = new KeyBinding("augustus.check.attack", -100, "augustus.check");
        set(gs, GameSettings.class, "field_74312_F", attack);
        set(mc, Minecraft.class, "field_71474_y", gs);
        me = alloc(FakeSP.class);
        DataWatcher dw = new DataWatcher(null); dw.func_75682_a(0, Byte.valueOf((byte)0));
        set(me, Entity.class, "field_70180_af", dw);
        set(mc, Minecraft.class, "field_71439_g", me);
        set(mc, Minecraft.class, "field_71441_e", alloc(WorldClient.class));
        ctx = new ClientContext(mc);
        mm = new ModuleManager(ctx);
        CoreModules.register(mm);
        InitialSettings.applyMissing(mm);
        perfect = (PerfectHitModule)mm.find("perfecthit");
        smart = (SmartClickingModule)mm.find("smartclicking");
        enemy = alloc(EntityOtherPlayerMP.class);
        set(enemy, Entity.class, "field_70180_af", dw);
        blaze = alloc(EntityBlaze.class);
        set(blaze, Entity.class, "field_70180_af", dw);
        Field gh = GameHooks.class.getDeclaredField("modules"); gh.setAccessible(true); gh.set(null, mm);
    }

    static void enable(Module m, boolean on) { mm.setEnabled(m, on, false); mm.applyPendingChanges(); }

    static void setRange(Module m, String key, double lo, double hi) { ((RangeSetting)m.findSetting(key)).set(new RangeSetting.Value(lo, hi)); }
    static void setNum(Module m, String key, double v) { ((NumberSetting)m.findSetting(key)).loadNumber(v); }
    static void setFlag(Module m, String key, boolean v) { ((BooleanSetting)m.findSetting(key)).set(v); }

    static void look(Entity e, int hurt) throws Exception {
        if (e == null) { mc.field_71476_x = null; return; }
        ((EntityLivingBase)e).field_70737_aN = hurt;
        mc.field_71476_x = new MovingObjectPosition(e);
    }

    static SemanticEvent click(Module m, int leftClicks, int press) {
        ClickState.setPressTime(attack, press);
        SemanticEvent e = new SemanticEvent(40);
        e.leftClicks = leftClicks;
        m.onEvent(ctx, e);
        return e;
    }

    // ---- 3a. PerfectHit ----
    static void perfectHit() throws Exception {
        enable(smart, false);
        enable(perfect, false);
        look(enemy, 1);
        check(!perfect.canPerfectHit(ctx), "a disabled PerfectHit must not report a perfect hit");
        enable(perfect, true);
        now += 10_000;
        check(!perfect.canPerfectHit(ctx), "no recent click: no perfect hit");
        // CPS 10 -> exactly 10 clicks in 20 ticks (fresh accumulators)
        setRange(perfect, "cps", 10, 10);
        click(perfect, 0, 1);
        int total = 0;
        for (int i = 0; i < 20; i++) { now += 10; total += click(perfect, 0, 0).leftClicks; }
        check(total == 10, "10 cps must produce 10 clicks in 20 ticks, got " + total);
        setRange(perfect, "cps", 20, 20);
        now += 50; click(perfect, 0, 1); now += 50;
        SemanticEvent e = click(perfect, 0, 1);
        check(e.leftClicks == 0, "a real click this tick adds nothing");
        now += 50;
        check(perfect.canPerfectHit(ctx), "recent click, target hurtTime 1: perfect hit");
        e = click(perfect, 0, 0);
        check(e.leftClicks == 1, "default 20 cps adds one click per tick, got " + e.leftClicks);
        look(enemy, 2);
        check(!perfect.canPerfectHit(ctx), "target hurtTime 2 is not hittable yet");
        e = click(perfect, 0, 0);
        check(e.leftClicks == 0, "no clicks while the target cannot be hit");
        look(enemy, 0);
        now += 400;
        check(!perfect.canPerfectHit(ctx), "more than MaxDelaySinceLastHit after the last click");
        click(perfect, 0, 1); now += 50;   // clicking again re-arms it
        check(perfect.canPerfectHit(ctx), "re-armed by a click");
        mc.field_71476_x = null;
        check(!perfect.canPerfectHit(ctx), "nothing under the crosshair");
        look(enemy, 0);
        // DCPS adds on top of a tick that already clicks
        setRange(perfect, "cps", 20, 20); setRange(perfect, "dcps", 20, 20);
        click(perfect, 0, 1); now += 50;
        check(click(perfect, 0, 0).leftClicks == 2, "cps 20 + dcps 20 give two clicks");
        setRange(perfect, "dcps", 0, 0);
        // force mode replaces the real clicks
        setFlag(perfect, "force_perfect_hit_clicks", true);
        SemanticEvent f = click(perfect, 0, 3);
        check(f.leftClicks == 1 && ClickState.pressTime(attack) == 0, "force: vanilla presses drained and replaced, leftClicks=" + f.leftClicks + " press=" + ClickState.pressTime(attack));
        setFlag(perfect, "force_perfect_hit_clicks", false);
        // when a real click exists this tick, PerfectHit stays out of the way
        check(click(perfect, 0, 2).leftClicks == 0, "does not stack on real clicks");
        check(click(perfect, 2, 0).leftClicks == 2, "does not stack on other modules' clicks");
        // Blaze: cannot be damaged between 75 and 225 ms after the last attack
        look(blaze, 0);
        ClickState.attackEntity(blaze, now - 100);
        click(perfect, 0, 1); now += 20;
        check(click(perfect, 0, 0).leftClicks == 0, "Blaze 100 ms after the last attack: clicks reduced to 0");
        ClickState.attackEntity(blaze, now);   // within 225 ms of the previous attack: the stamp must not move
        check(ClickState.lastDamageAttackTime(blaze) == now - 120, "attack stamp must only move after 225 ms");
        now += 130;
        check(click(perfect, 0, 0).leftClicks == 1, "Blaze 250 ms after the last attack can be hit again");
        now -= 130;
        setFlag(perfect, "reduce_cps_if_you_can_not_hit_a_target", false);
        click(perfect, 0, 1); now += 20;
        check(click(perfect, 0, 0).leftClicks == 1, "reduction switched off");
        setFlag(perfect, "reduce_cps_if_you_can_not_hit_a_target", true);
        look(null, 0);
        enable(perfect, false);
    }

    // ---- 3b. SmartClicking ----
    static void smartClicking() throws Exception {
        enable(perfect, false);
        enable(smart, true);
        Rand.Source real = Rand.source;
        look(enemy, 6);
        // hurtTime 6 lies in the (2..3, 9..10] window
        smart.onEvent(ctx, new SemanticEvent(41));
        check(smart.isSuppressingClicks(), "hurtTime 6 is inside the window: suppress");
        check(click(smart, 1, 0).leftClicks == 0, "suppressed click removed");
        look(enemy, 2);
        smart.onEvent(ctx, new SemanticEvent(41));
        check(!smart.isSuppressingClicks(), "hurtTime 2 is below the window");
        check(click(smart, 1, 0).leftClicks == 1, "click outside the window passes");
        look(enemy, 11);
        smart.onEvent(ctx, new SemanticEvent(41));
        check(!smart.isSuppressingClicks(), "hurtTime above the window end");
        // window end is hurtTime <= end
        for (int end : new int[]{9, 10}) {
            setRange(smart, "smart_hurttime_end", end, end);
            look(enemy, 10);
            ((EntityLivingBase)enemy).field_70737_aN = 10;
            smart.onEvent(ctx, new SemanticEvent(41));
            // hurtTime == 10 rolls a fresh end value inside [end,end] first
            check(smart.isSuppressingClicks() == (end == 10), "hurtTime 10 with end " + end + " suppress=" + smart.isSuppressingClicks());
        }
        setRange(smart, "smart_hurttime_end", 9, 10);
        // chance 0: never suppress (the roll happens when hurtTime is 10)
        setNum(smart, "chance", 0);
        Rand.source = fixedDouble(0.5);
        look(enemy, 10); smart.onEvent(ctx, new SemanticEvent(41));
        look(enemy, 6); smart.onEvent(ctx, new SemanticEvent(41));
        check(!smart.isSuppressingClicks(), "chance 0 never suppresses");
        setNum(smart, "chance", 100);
        look(enemy, 10); smart.onEvent(ctx, new SemanticEvent(41));
        look(enemy, 6); smart.onEvent(ctx, new SemanticEvent(41));
        check(smart.isSuppressingClicks(), "chance 100 suppresses");
        Rand.source = real;
        // crosshair on a block/nothing: no suppression unless reduce_clicking_in_air
        mc.field_71476_x = null; smart.onEvent(ctx, new SemanticEvent(41));
        check(!smart.isSuppressingClicks(), "nothing under the crosshair");
        // fake attacks: click stays, but becomes a miss
        look(enemy, 6); setFlag(smart, "fake_attacks", true);
        smart.onEvent(ctx, new SemanticEvent(41));
        SemanticEvent e = click(smart, 1, 0);
        check(e.leftClicks == 1 && mc.field_71476_x.field_72313_a == MovingObjectPosition.MovingObjectType.MISS, "fake attack keeps the click but turns the hit into a miss");
        setFlag(smart, "fake_attacks", false);
        // critical clicks are left alone
        look(enemy, 6); smart.onEvent(ctx, new SemanticEvent(41));
        ClickState.setPressTime(attack, 0);
        SemanticEvent crit = new SemanticEvent(40); crit.leftClicks = 1; crit.criticalHit = true; smart.onEvent(ctx, crit);
        check(crit.leftClicks == 1, "critical hit clicks are not suppressed");
        // max duration: after N click-less ticks while suppressing, one click is forced
        setRange(smart, "max_duration", 3, 3);
        smart.onEvent(ctx, new SemanticEvent(41)); click(smart, 1, 0);   // reset the tick counter
        int forcedAt = -1;
        for (int tick = 1; tick <= 8 && forcedAt < 0; tick++) {
            look(enemy, 6); smart.onEvent(ctx, new SemanticEvent(41));
            if (click(smart, 0, 0).leftClicks > 0) forcedAt = tick;
        }
        check(forcedAt == 4, "forced click expected after 3 click-less ticks, on tick 4, got " + forcedAt);
        setRange(smart, "max_duration", 10, 10);
        // ratio bypass thins clicks that were not suppressed, from the recent history
        look(enemy, 2); setFlag(smart, "ratio_bypass", true); setNum(smart, "ratio_strength", 1.0);
        Rand.source = fixedDouble(0.99);
        for (int i = 0; i < 40; i++) { look(enemy, 6); smart.onEvent(ctx, new SemanticEvent(41)); click(smart, 1, 0); }   // fills the window with suppressed ticks
        look(enemy, 2); smart.onEvent(ctx, new SemanticEvent(41));
        check(click(smart, 1, 0).leftClicks == 0, "ratio bypass drops a click when the recent click ratio is low");
        for (int i = 0; i < 80; i++) { smart.onEvent(ctx, new SemanticEvent(41)); click(smart, 1, 0); }
        check(click(smart, 1, 0).leftClicks == 1, "ratio bypass keeps clicks once the window is full of clicks");
        Rand.source = real; setFlag(smart, "ratio_bypass", false);
        // onEnable resets suppression
        look(enemy, 6); smart.onEvent(ctx, new SemanticEvent(41));
        enable(smart, false); enable(smart, true);
        check(!smart.isSuppressingClicks(), "enabling resets the suppression state");
        // shouldReduceSprintKnockback is constant true on a client world (attackEntityFrom is false there)
        boolean allTrue = true;
        Random r = new Random(1);
        for (int i = 0; i < 500; i++) {
            me.field_70165_t = r.nextDouble() * 10; me.field_70161_v = r.nextDouble() * 10; me.field_70159_w = r.nextGaussian() * 0.3; me.field_70179_y = r.nextGaussian() * 0.3;
            enemy.field_70165_t = r.nextDouble() * 10; enemy.field_70161_v = r.nextDouble() * 10;
            allTrue &= CombatOptimization.shouldReduceSprintKnockback(me, enemy, (float)(r.nextDouble() * 360 - 180));
        }
        check(allTrue, "shouldReduceSprintKnockback must be true for every input on a client world");
        look(null, 0);
        enable(smart, false);
    }

    static Rand.Source fixedDouble(double d) {
        final Rand.Source base = Rand.source;
        return new Rand.Source() {
            public int nextInt(int a, int b) { return base.nextInt(a, b); }
            public int nextSecureInt(int a, int b) { return base.nextSecureInt(a, b); }
            public double nextDouble() { return d; }
        };
    }

    // ---- 4. click phase glue ----
    static void clickPhase() throws Exception {
        enable(perfect, false); enable(smart, false);
        look(enemy, 6);
        ClickState.setPressTime(attack, 2);
        GameHooks.clickPhase();
        check(ClickState.pressTime(attack) == 2, "with both modules off the vanilla press count is untouched, got " + ClickState.pressTime(attack));
        enable(smart, true);
        ClickState.setPressTime(attack, 2);
        GameHooks.clickPhase();
        check(ClickState.pressTime(attack) == 0, "SmartClicking removes presses in its window, got " + ClickState.pressTime(attack));
        look(enemy, 2);
        ClickState.setPressTime(attack, 2);
        GameHooks.clickPhase();
        check(ClickState.pressTime(attack) == 2, "outside the window both presses survive, got " + ClickState.pressTime(attack));
        enable(smart, false);
        enable(perfect, true);
        look(enemy, 0); now += 10_000;
        ClickState.setPressTime(attack, 1); GameHooks.clickPhase();
        check(ClickState.pressTime(attack) == 1, "a real click still clicks once");
        now += 50; ClickState.setPressTime(attack, 0); GameHooks.clickPhase();
        check(ClickState.pressTime(attack) == 1, "PerfectHit adds the click the real mouse did not make, got " + ClickState.pressTime(attack));
        // clicks executed in a tick enter the history at the start of the next click phase, 19 ticks deep
        ClickState.recentClicksBuffer.clear(); ClickState.clicksThisTick = 0;
        ClickState.clickExecuted(); ClickState.clickExecuted(); ClickState.beginTick();
        check(ClickState.recentClicksBuffer.sum() == 2.0 && ClickState.clicksThisTick == 0, "executed clicks are buffered once per tick");
        for (int i = 0; i < 19; i++) ClickState.beginTick();
        check(ClickState.recentClicksBuffer.sum() == 0.0 && ClickState.recentClicksBuffer.size() == 19, "history keeps the last 19 ticks");
        enable(perfect, false);
    }


    // ---- 5. Hit delay fix of Perfect Hit + KBDisplacement ----
    static class FakeWorld extends WorldClient {
        static boolean wide = false;
        FakeWorld() { super(null, null, 0, null, null); }
        @Override public boolean func_175623_d(BlockPos p) {
            if (wide) return false;
            return !(p.func_177956_o() == 64 && p.func_177958_n() >= -1 && p.func_177958_n() <= 1 && p.func_177952_p() >= -1 && p.func_177952_p() <= 12);
        }
    }

    @SuppressWarnings("unchecked")
    static Object call(Object o, String name, Object... args) throws Exception {
        for (java.lang.reflect.Method m : o.getClass().getDeclaredMethods()) {
            if (m.getName().equals(name) && m.getParameterTypes().length == args.length) { m.setAccessible(true); return m.invoke(o, args); }
        }
        throw new NoSuchMethodException(name);
    }

    static Object get(Object o, String name) throws Exception {
        Field f = o.getClass().getDeclaredField(name); f.setAccessible(true); return f.get(o);
    }

    static void put(Object o, String name, Object v) throws Exception {
        Field f = o.getClass().getDeclaredField(name); f.setAccessible(true); f.set(o, v);
    }

    static boolean near(double a, double b) { return Math.abs(a - b) < 1e-9 * Math.max(1.0, Math.abs(b)); }

    static void hitDelayFix() throws Exception {
        enable(perfect, true);
        setFlag(perfect, "no_hit_delay_after_miss", true);
        dev.slinky.client.MinecraftFields.setLeftClickCounter(mc, 10);
        perfect.afterClick(ctx, 0);
        check(dev.slinky.client.MinecraftFields.leftClickCounter(mc) == 0, "a miss (counter 0 -> 10 inside clickMouse) is reset to 0");
        dev.slinky.client.MinecraftFields.setLeftClickCounter(mc, 10);
        perfect.afterClick(ctx, 4);
        check(dev.slinky.client.MinecraftFields.leftClickCounter(mc) == 10, "a click that was blocked by the delay (counter was 4) must not clear it");
        dev.slinky.client.MinecraftFields.setLeftClickCounter(mc, 7);
        perfect.afterClick(ctx, 0);
        check(dev.slinky.client.MinecraftFields.leftClickCounter(mc) == 7, "only the vanilla miss value 10 is reset");
        setFlag(perfect, "no_hit_delay_after_miss", false);
        dev.slinky.client.MinecraftFields.setLeftClickCounter(mc, 10);
        perfect.afterClick(ctx, 0);
        check(dev.slinky.client.MinecraftFields.leftClickCounter(mc) == 10, "setting off keeps vanilla behaviour");
        setFlag(perfect, "no_hit_delay_after_miss", true);
        enable(perfect, false);
        dev.slinky.client.MinecraftFields.setLeftClickCounter(mc, 0);
    }

    static void knockbackDisplace() throws Exception {
        // golden values: independent Python transcription of the Augustus source (see CHANGES.md)
        KnockbackTrajectory.Ground g = (x, y, z) -> !(y == 64 && x >= -1 && x <= 1 && z >= -1 && z <= 3);
        Object[][] sims = {
            {0.0f, true, 1.0978026755131682, 44.78182598598872, 11.968497799427466, 722.0},
            {90.0f, true, -4.1860763953221145, 44.78182598598872, 6.68461872859218, 678.0},
            {180.0f, false, 0.9606929837184116, 64.56513093404666, 1.6528617256244733, 21.0},
            {270.0f, true, 6.381681746348454, 44.78182598598872, 6.684618728592176, 700.0}};
        for (Object[] c : sims) {
            KnockbackTrajectory.Result r = KnockbackTrajectory.simulate(g, 0.0, -1.0, 0.5, 65.0, 2.5, 0.0, 0.0, 0.0, 0.6, ((Float)c[0]).floatValue(), 20);
            check(r.fallsOffEdge == (Boolean)c[1] && near(r.endX, (Double)c[2]) && near(r.endY, (Double)c[3]) && near(r.endZ, (Double)c[4]) && near(r.dropScore, (Double)c[5]), "simulateKnockback yaw " + c[0] + " -> " + r.fallsOffEdge + " " + r.endX + " " + r.endY + " " + r.endZ + " " + r.dropScore);
        }
        KnockbackTrajectory.Result moving = KnockbackTrajectory.simulate(g, 1.0, 2.0, 0.5, 65.0, 2.5, 0.1, -0.0784, -0.05, 0.6, 200.0f, 20);
        check(!moving.fallsOffEdge && near(moving.endX, 0.014581268705770707) && near(moving.endY, 64.63333585646681) && near(moving.endZ, 0.8356603214702663) && near(moving.dropScore, 19.0), "simulateKnockback with target motion");
        check(Math.abs(KnockbackTrajectory.angleDelta(0, -1, 0.5, 2.5, 90.0f) - 56.365571649365975) < 1e-4 && Math.abs(KnockbackTrajectory.angleDelta(0, -1, 0.5, 2.5, 0.0f) - 4.517473515986134) < 1e-4 && KnockbackTrajectory.angleDelta(3, 4, 1, 2, 135.0f) < 1e-4 && KnockbackTrajectory.angleDelta(0, 0, 0, 0, 30.0f) == 0.0f, "calculateKnockbackAngleDelta " + KnockbackTrajectory.angleDelta(0, -1, 0.5, 2.5, 90.0f) + " " + KnockbackTrajectory.angleDelta(0, -1, 0.5, 2.5, 0.0f) + " " + KnockbackTrajectory.angleDelta(3, 4, 1, 2, 135.0f));
        check(KnockbackTrajectory.wrap180(190.0f) == -170.0f && KnockbackTrajectory.wrap180(-190.0f) == 170.0f && KnockbackTrajectory.wrap180(180.0f) == -180.0f && KnockbackTrajectory.wrap180(720.0f) == 0.0f, "wrapAngleTo180");
        enemy.field_70130_N = 0.6f;
        double[] np = EntityPick.nearestPointAt(3.0, 70.0, -2.0, enemy, 1.8, 0.0, 64.0, 0.0);
        double half = (double)(0.6f / 2.0f) + (double)0.1f;
        check(near(np[0], half) && near(np[1], 64.0 + 1.8 + (double)0.1f) && near(np[2], -half), "nearest point on the displaced hit box: " + Arrays.toString(np));
        np = EntityPick.nearestPointAt(0.05, 64.5, 0.0, enemy, 1.8, 0.0, 64.0, 0.0);
        check(np[0] == 0.05 && np[1] == 64.5 && np[2] == 0.0, "an eye inside the box is its own nearest point");

        KnockbackDisplaceModule kbd = (KnockbackDisplaceModule)mm.find("knockbackdisplace");
        check(kbd != null, "module registered");
        check(EvidenceCatalog.priority("Knockback Displace", 40) < EvidenceCatalog.priority("Smart Clicking", 40) && EvidenceCatalog.priority("Smart Clicking", 40) < EvidenceCatalog.priority("Perfect Hit", 40), "click event order PerfectHit, SmartClicking, KBDisplacement (Augustus priorities 99999, 100000, 100010)");
        // predicted position
        enemy.field_70165_t = 0.5; enemy.field_70163_u = 65.0; enemy.field_70161_v = 0.5;
        double[] pp = KnockbackDisplaceModule.predictedPosition(enemy);
        check(pp[0] == 0.5 && pp[1] == 65.0 && pp[2] == 0.5, "no interpolation pending: predicted = current position");
        setInt(enemy, EntityOtherPlayerMP.class, "field_71184_b", 3);
        setDouble(enemy, EntityOtherPlayerMP.class, "field_71185_c", 3.5);
        setDouble(enemy, EntityOtherPlayerMP.class, "field_71182_d", 65.0);
        setDouble(enemy, EntityOtherPlayerMP.class, "field_71183_e", -2.5);
        pp = KnockbackDisplaceModule.predictedPosition(enemy);
        check(near(pp[0], 0.5 + 3.0 / 3.0) && pp[1] == 65.0 && near(pp[2], 0.5 - 3.0 / 3.0), "interpolating entity: position + (target - position) / steps: " + Arrays.toString(pp));
        setInt(enemy, EntityOtherPlayerMP.class, "field_71184_b", 0);

        // dynamic mode against a fake world
        World0.install();
        enemy.field_70130_N = 0.6f;
        enemy.field_70159_w = 0.0; enemy.field_70181_x = 0.0; enemy.field_70179_y = 0.0;
        enemy.field_70165_t = 0.5; enemy.field_70163_u = 65.0; enemy.field_70161_v = 0.5;
        me.field_70165_t = 0.0; me.field_70163_u = 65.0; me.field_70161_v = -1.0; me.field_70177_z = 10.0f;
        double[] target = {0.5, 65.0, 0.5};
        Float best = (Float)call(kbd, "dynamicYaw", ctx, enemy, target);
        check(best != null && best.floatValue() == -112.5f, "dynamic: yaw with the largest drop that falls off the edge (expected -112.5), got " + best);
        me.field_70161_v = 3.0;
        best = (Float)call(kbd, "dynamicYaw", ctx, enemy, target);
        check(best != null && best.floatValue() == 135.0f, "dynamic, other side (expected 135), got " + best);
        FakeWorld.wide = true;
        check(call(kbd, "dynamicYaw", ctx, enemy, target) == null, "dynamic: nothing falls off -> no yaw");
        FakeWorld.wide = false;
        // mode / fallback selection
        ((dev.slinky.setting.ChoiceSetting)kbd.findSetting("mode")).set(1);
        ((dev.slinky.setting.ChoiceSetting)kbd.findSetting("dynamic_fallback_mode")).set(1);
        setRange(kbd, "yaw_offset", 90, 90);
        me.field_70161_v = 3.0;
        FakeWorld.wide = true;
        check(call(kbd, "computeDisplacementYaw", ctx, enemy, target) == null, "dynamic with fallback None and no edge: no displacement");
        ((dev.slinky.setting.ChoiceSetting)kbd.findSetting("dynamic_fallback_mode")).set(0);
        Float fb = (Float)call(kbd, "computeDisplacementYaw", ctx, enemy, target);
        check(fb != null && fb.floatValue() == 100.0f, "dynamic with fallback Constant: player yaw 10 + offset 90 = 100, got " + fb);
        FakeWorld.wide = false;
        ((dev.slinky.setting.ChoiceSetting)kbd.findSetting("mode")).set(0);
        setRange(kbd, "yaw_offset", -100, -80);
        me.field_70177_z = 170.0f;
        for (int i = 0; i < 50; i++) {
            float y = ((Float)call(kbd, "computeDisplacementYaw", ctx, enemy, target)).floatValue();
            float d = KnockbackTrajectory.wrap180(y - 170.0f);
            check(y >= -180.0f && y < 180.0f && d >= -100.0f && d <= -80.0f, "constant yaw wraps to [-180,180) and stays 80..100 deg to the left: " + y);
        }
        setRange(kbd, "yaw_offset", 80, 100);
        me.field_70177_z = 0.0f;

        // click handling: the forced attack of the tick after a displacement
        enable(kbd, true);
        look(enemy, 10);
        dev.slinky.client.MinecraftFields.setLeftClickCounter(mc, 7);
        put(kbd, "pendingForceAttack", Boolean.TRUE);
        SemanticEvent e = click(kbd, 0, 0);
        check(e.leftClicks == 1 && dev.slinky.client.MinecraftFields.leftClickCounter(mc) == 0 && !(Boolean)get(kbd, "pendingForceAttack"), "force attack after displacement: one click added, miss delay cleared");
        put(kbd, "pendingForceAttack", Boolean.TRUE);
        e = click(kbd, 0, 1);
        check(e.leftClicks == 0 && !(Boolean)get(kbd, "pendingForceAttack"), "a real click this tick: nothing forced");
        put(kbd, "pendingForceAttack", Boolean.TRUE);
        e = click(kbd, 2, 0);
        check(e.leftClicks == 2, "clicks of other modules count as clicks: nothing forced");
        put(kbd, "pendingForceAttack", Boolean.TRUE);
        setFlag(kbd, "force_attack", false);
        check(click(kbd, 0, 0).leftClicks == 0, "force attack off");
        setFlag(kbd, "force_attack", true);
        put(kbd, "pendingForceAttack", Boolean.TRUE);
        look(null, 0);
        check(click(kbd, 0, 0).leftClicks == 0, "nothing under the crosshair: nothing forced");
        put(kbd, "pendingForceAttack", Boolean.FALSE);
        look(enemy, 10);
        check(click(kbd, 0, 0).leftClicks == 0 && !(Boolean)get(kbd, "pendingForceAttack"), "no displacement pending: nothing happens");
        put(kbd, "displacing", Boolean.TRUE);
        check(click(kbd, 0, 0).leftClicks == 0 && (Boolean)get(kbd, "pendingForceAttack"), "displaced tick arms the forced attack for the next tick");
        put(kbd, "displacing", Boolean.FALSE);
        // a click within 250 ms blocks the idle trigger
        put(kbd, "pendingForceAttack", Boolean.FALSE);
        click(kbd, 0, 1);
        check(call(kbd, "findTargetEntity", ctx) == null, "clicked just now: the idle trigger does not fire");
        setFlag(kbd, "only_at_aim_target", true);
        check(call(kbd, "findTargetEntity", ctx) == null, "only at aim target: no aim assist target -> none");
        setFlag(kbd, "only_at_aim_target", false);
        // the click phase hands the forced click to vanilla
        put(kbd, "pendingForceAttack", Boolean.TRUE);
        look(enemy, 10);
        dev.slinky.client.MinecraftFields.setLeftClickCounter(mc, 9);
        ClickState.setPressTime(attack, 0);
        GameHooks.clickPhase();
        check(ClickState.pressTime(attack) == 1 && dev.slinky.client.MinecraftFields.leftClickCounter(mc) == 0, "clickPhase: forced attack reaches the vanilla click loop");
        ClickState.setPressTime(attack, 2);
        GameHooks.clickPhase();
        check(ClickState.pressTime(attack) == 2, "clickPhase with KBDisplacement on keeps real presses");
        enable(kbd, false);
        look(null, 0);
    }

    // Installs FakeWorld as the client world.
    static class World0 {
        static void install() throws Exception {
            FakeWorld w = alloc(FakeWorld.class);
            set(mc, Minecraft.class, "field_71441_e", w);
        }
    }

    public static void main(String[] a) throws Exception {
        Field f = sun.misc.Unsafe.class.getDeclaredField("theUnsafe"); f.setAccessible(true); U = (sun.misc.Unsafe)f.get(null);
        helpers();
        ranges();
        world();
        perfectHit();
        smartClicking();
        clickPhase();
        hitDelayFix();
        knockbackDisplace();
        System.out.println("bad=" + bad);
    }
}
