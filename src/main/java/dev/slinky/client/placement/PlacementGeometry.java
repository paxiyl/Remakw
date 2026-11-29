package dev.slinky.client.placement;

import dev.slinky.client.action.ActionConstants;
import dev.slinky.client.rotation.RotationMath;
import net.minecraft.util.Vec3;

public strictfp final class PlacementGeometry {
    private PlacementGeometry() {
    }

    private static double narrow(double v) {
        return (float)v;
    }

    private static double min(double a, double b) {
        return a < b ? a : b;
    }

    private static double max(double a, double b) {
        return a > b ? a : b;
    }

    private static double minRight(double a, double b) {
        return Double.isNaN(b) ? a : PlacementGeometry.min(a, b);
    }

    private static double maxRight(double a, double b) {
        return Double.isNaN(b) ? a : PlacementGeometry.max(a, b);
    }

    public static Vec3 rayPoint(double[] b, Vec3 o, Vec3 v) {
        double numerator = ActionConstants.d(1304712);
        double limit = ActionConstants.d(1304720);
        double x0 = PlacementGeometry.narrow((b[0] - o.field_72450_a) * (numerator / v.field_72450_a));
        double x1 = PlacementGeometry.narrow((b[3] - o.field_72450_a) * (numerator / v.field_72450_a));
        double entryX = PlacementGeometry.narrow(PlacementGeometry.min(PlacementGeometry.max(x0, 0.0), PlacementGeometry.max(x1, 0.0)));
        double exitX = PlacementGeometry.narrow(PlacementGeometry.max(PlacementGeometry.min(x0, limit), PlacementGeometry.min(x1, limit)));
        double y0 = PlacementGeometry.narrow((b[1] - o.field_72448_b) * (numerator / v.field_72448_b));
        double y1 = PlacementGeometry.narrow((b[4] - o.field_72448_b) * (numerator / v.field_72448_b));
        double entryY = PlacementGeometry.narrow(PlacementGeometry.min(PlacementGeometry.max(y0, entryX), PlacementGeometry.max(y1, entryX)));
        double exitY = PlacementGeometry.narrow(PlacementGeometry.max(PlacementGeometry.min(y0, exitX), PlacementGeometry.min(y1, exitX)));
        double z0 = PlacementGeometry.narrow((b[2] - o.field_72449_c) * (numerator / v.field_72449_c));
        double z1 = PlacementGeometry.narrow((b[5] - o.field_72449_c) * (numerator / v.field_72449_c));
        float entry = (float)PlacementGeometry.minRight(PlacementGeometry.maxRight(entryY, z1), PlacementGeometry.maxRight(entryY, z0));
        float exit = (float)PlacementGeometry.maxRight(PlacementGeometry.minRight(exitY, z1), PlacementGeometry.minRight(exitY, z0));
        return !(exit <= entry) && !(ActionConstants.f(1304728) < entry) ? new Vec3(o.field_72450_a + v.field_72450_a * (double)entry, o.field_72448_b + v.field_72448_b * (double)entry, o.field_72449_c + v.field_72449_c * (double)entry) : null;
    }

    public static Vec3 direction(float yaw, float pitch) {
        float yr = (float)((double)yaw * ActionConstants.d(1374032) / ActionConstants.d(1374040) + ActionConstants.d(1374032));
        float pr = (float)((double)pitch * ActionConstants.d(1374032) / ActionConstants.d(1374040));
        float yc = RotationMath.cosine(yr);
        float ys = RotationMath.sine(yr);
        float pc = RotationMath.cosine(pr);
        float ps = RotationMath.sine(pr);
        float negative = Float.intBitsToFloat(Float.floatToRawIntBits(pc) ^ ActionConstants.intAt(1374048));
        return new Vec3((double)(ys * negative), (double)ps, (double)(negative * yc));
    }

    public static double squared(Vec3 a, Vec3 b) {
        double x = a.field_72450_a - b.field_72450_a;
        double y = a.field_72448_b - b.field_72448_b;
        double z = a.field_72449_c - b.field_72449_c;
        return z * z + (x * x + y * y);
    }

    public static int magnitude(int value) {
        int negated = -value;
        return negated < 0 ? value : negated;
    }

    public static long absdiff(int a, int b) {
        return Integer.toUnsignedLong(b < a ? a - b : b - a);
    }
}

