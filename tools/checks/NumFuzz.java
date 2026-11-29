import dev.slinky.client.numeric.*;
import java.util.*;

public class NumFuzz {
    static int fails = 0; static Map<String,Integer> per = new TreeMap<>();
    static void chk(String what, double got, double exp, double tolUlp, Object in) {
        boolean ok;
        if (Double.isNaN(exp)) ok = Double.isNaN(got);
        else if (Double.isInfinite(exp)) ok = got == exp;
        else { double ulp = what.endsWith("f") ? Math.max(Math.ulp((float) exp), Float.MIN_VALUE) : Math.max(Math.ulp(exp), Double.MIN_VALUE); ok = Math.abs(got - exp) <= tolUlp * ulp; }
        if (!ok) per.merge(what,1,Integer::sum); if (!ok && per.get(what) <= 4) System.out.println("FAIL " + what + " in=" + in + " got=" + got + " exp=" + exp);
    }
    public static void main(String[] a) {
        Random r = new Random(42);
        float[] special = {0f, -0f, 1f, -1f, 0.5f, 3.14159265f, 1e-10f, 1e10f, 1e30f, -1e30f, Float.MAX_VALUE, Float.MIN_VALUE, Float.NaN, Float.POSITIVE_INFINITY, Float.NEGATIVE_INFINITY, 100000f, 6.2831855f, 1.5707964f, 3.1415927f, 12.566371f};
        List<Float> fs = new ArrayList<>();
        for (float s : special) fs.add(s);
        for (int i = 0; i < 200000; i++) {
            int m = r.nextInt(4);
            float v = m == 0 ? (r.nextFloat() - 0.5f) * 20 : m == 1 ? (r.nextFloat() - 0.5f) * 2000 : m == 2 ? (float) Math.pow(10, r.nextInt(40) - 20) * (r.nextBoolean() ? 1 : -1) : Float.intBitsToFloat(r.nextInt());
            fs.add(v);
        }
        for (float v : fs) {
            chk("sinf", FloatTrigonometry.sine(v), (float) StrictMath.sin(v), 1, v);
            chk("cosf", FloatTrigonometry.cosine(v), (float) StrictMath.cos(v), 1, v);
            if (v >= 0 || Float.isNaN(v)) chk("sqrtf", FloatNumeric.sqrt(v), (float) Math.sqrt(v), 0, v);
            else chk("sqrtf-", FloatNumeric.sqrt(v), (float) Math.sqrt(v), 0, v);
            chk("logf", FloatNumeric.log(v), (float) StrictMath.log(v), 1, v);
            if (Math.abs(v) < 80 || Float.isNaN(v) || Float.isInfinite(v)) chk("expf", FloatNumeric.exp(v), (float) StrictMath.exp(v), 1, v);
            chk("roundf", FloatNumeric.round(v), (float) Math.round((double) v) == (long) Math.round((double) v) ? Math.rint(v) == v ? v : (float)(v < 0 ? -Math.floor(-v + 0.5) : Math.floor(v + 0.5)) : v, 0, v);
            chk("truncf", FloatNumeric.truncate(v), v < 0 ? Math.ceil(v) : Math.floor(v), 0, v);
        }
        for (int i = 0; i < 100000; i++) {
            float x = (float) ((r.nextDouble() - 0.5) * 2000), y = (float) ((r.nextDouble() - 0.5) * 720);
            if (y == 0) continue;
            chk("fmodf", FloatNumeric.remainder(x, y), x % y, 0, x + "," + y);
        }
        for (int i = 0; i < 100000; i++) {
            double d = (r.nextDouble() - 0.5) * (r.nextBoolean() ? 20 : 1e6);
            chk("sin", DoubleTrigonometry.sine(d), StrictMath.sin(d), 1, d);
            chk("sqrt", DoubleNumeric.sqrt(Math.abs(d)), Math.sqrt(Math.abs(d)), 0, d);
            chk("floor", DoubleNumeric.floor(d), Math.floor(d), 0, d);
            double e = (r.nextDouble() - 0.5) * 360; if (e != 0) chk("fmod", DoubleNumeric.remainder(d, e), d % e, 0, d + "," + e);
            int sc = r.nextInt(40) - 20;
            chk("scale", DoubleNumeric.scale(d, sc), Math.scalb(d, sc), 0, d + "," + sc);
        }
        for (int i = 0; i < 20000; i++) { float v = (float)(r.nextDouble()*100), s = r.nextInt(30)-15; chk("scalef", FloatNumeric.scale(v,(int)s), Math.scalb(v,(int)s), 0, v+","+s); }
        System.out.println("PER-FUNCTION FAILS: " + per);
    }
}
