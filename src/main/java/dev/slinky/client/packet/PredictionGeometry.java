package dev.slinky.client.packet;

import dev.slinky.client.rotation.RotationMath;
import net.minecraft.util.Vec3;

public strictfp final class PredictionGeometry {
    private PredictionGeometry() {
    }

    private static double f(double x) {
        return (float)x;
    }

    private static double min(double x, double y) {
        return x < y ? x : y;
    }

    private static double max(double x, double y) {
        return x > y ? x : y;
    }

    private static double minRight(double x, double y) {
        return Double.isNaN(y) ? x : PredictionGeometry.min(x, y);
    }

    private static double maxRight(double x, double y) {
        return Double.isNaN(y) ? x : PredictionGeometry.max(x, y);
    }

    public static boolean ray(double[] box, Vec3 origin, Vec3 ray) {
        return PredictionGeometry.ray(box, new double[]{origin.field_72450_a, origin.field_72448_b, origin.field_72449_c}, new double[]{ray.field_72450_a, ray.field_72448_b, ray.field_72449_c});
    }

    public static boolean ray(double[] box, double[] origin, double[] ray) {
        float exit;
        double x0 = PredictionGeometry.f((box[0] - origin[0]) * (1.0 / ray[0]));
        double x1 = PredictionGeometry.f((box[3] - origin[0]) * (1.0 / ray[0]));
        double enterX = PredictionGeometry.f(PredictionGeometry.min(PredictionGeometry.max(x0, 0.0), PredictionGeometry.max(x1, 0.0)));
        double exitX = PredictionGeometry.f(PredictionGeometry.max(PredictionGeometry.min(x0, Double.POSITIVE_INFINITY), PredictionGeometry.min(x1, Double.POSITIVE_INFINITY)));
        double y0 = PredictionGeometry.f((box[1] - origin[1]) * (1.0 / ray[1]));
        double y1 = PredictionGeometry.f((box[4] - origin[1]) * (1.0 / ray[1]));
        double enterY = PredictionGeometry.f(PredictionGeometry.min(PredictionGeometry.max(y0, enterX), PredictionGeometry.max(y1, enterX)));
        double exitY = PredictionGeometry.f(PredictionGeometry.max(PredictionGeometry.min(y0, exitX), PredictionGeometry.min(y1, exitX)));
        double z0 = PredictionGeometry.f((box[2] - origin[2]) * (1.0 / ray[2]));
        double z1 = PredictionGeometry.f((box[5] - origin[2]) * (1.0 / ray[2]));
        float entry = (float)PredictionGeometry.minRight(PredictionGeometry.maxRight(enterY, z1), PredictionGeometry.maxRight(enterY, z0));
        return entry < (exit = (float)PredictionGeometry.maxRight(PredictionGeometry.minRight(exitY, z1), PredictionGeometry.minRight(exitY, z0))) && entry <= 1.0f;
    }

    public static Vec3 clamp(double[] box, Vec3 point) {
        return new Vec3(RotationMath.clamp(box[0], box[3], point.field_72450_a), RotationMath.clamp(box[1], box[4], point.field_72448_b), RotationMath.clamp(box[2], box[5], point.field_72449_c));
    }

    public static Vec3 movement(float yaw, float forward, float lateral, float speed) {
        double[] xz = RotationMath.movement(yaw, forward, lateral, speed);
        return new Vec3(xz[0], 0.0, xz[1]);
    }

    public static Vec3 scale(Vec3 value, double factor) {
        return new Vec3(value.field_72450_a * factor, value.field_72448_b * factor, value.field_72449_c * factor);
    }
}

