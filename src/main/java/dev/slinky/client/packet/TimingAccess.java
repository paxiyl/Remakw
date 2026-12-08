package dev.slinky.client.packet;

import dev.slinky.client.ClientContext;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.inject.ReflectionHelper;
import java.lang.reflect.Field;
import net.minecraft.client.entity.EntityOtherPlayerMP;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.util.Vec3;

public strictfp final class TimingAccess {
    private static final Field X = ReflectionHelper.findField(EntityOtherPlayerMP.class, "otherPlayerMPX", "field_71185_c");
    private static final Field Y = ReflectionHelper.findField(EntityOtherPlayerMP.class, "otherPlayerMPY", "field_71182_d");
    private static final Field Z = ReflectionHelper.findField(EntityOtherPlayerMP.class, "otherPlayerMPZ", "field_71183_e");
    private static final Field TICKS = ReflectionHelper.findField(EntityOtherPlayerMP.class, "otherPlayerMPPosRotationIncrements", "field_71184_b");
    private static final Field YAW = ReflectionHelper.findField(EntityOtherPlayerMP.class, "otherPlayerMPYaw", "field_71180_f");

    private TimingAccess() {
    }

    public static Vec3 position(Entity p) {
        return new Vec3(p.field_70165_t, p.field_70163_u, p.field_70161_v);
    }

    public static Vec3 server(Entity p) {
        if (!(p instanceof EntityOtherPlayerMP)) {
            return TimingAccess.position(p);
        }
        try {
            return new Vec3(X.getDouble(p), Y.getDouble(p), Z.getDouble(p));
        }
        catch (IllegalAccessException var2) {
            throw new IllegalStateException(var2);
        }
    }

    public static int interpolationTicks(Entity p) {
        if (!(p instanceof EntityOtherPlayerMP)) {
            return 0;
        }
        try {
            return TICKS.getInt(p);
        }
        catch (IllegalAccessException var2) {
            throw new IllegalStateException(var2);
        }
    }

    public static double serverYaw(Entity p) {
        if (!(p instanceof EntityOtherPlayerMP)) {
            return p.field_70177_z;
        }
        try {
            return YAW.getDouble(p);
        }
        catch (IllegalAccessException var2) {
            throw new IllegalStateException(var2);
        }
    }

    public static boolean facingPlayer(ClientContext c) {
        Vec3 self = TimingAccess.position((Entity)c.player());
        for (EntityPlayer p : c.world().field_73010_i) {
            float angle;
            if (p == c.player() || TimingAccess.squared(self, TimingAccess.position((Entity)p)) > 36.0 || RotationMath.abs(angle = RotationMath.wrap(RotationMath.angles(self, TimingAccess.position((Entity)p))[0] - c.player().field_70177_z)) > 90.0f) continue;
            return true;
        }
        return false;
    }

    public static double squared(Vec3 a, Vec3 b) {
        double x = a.field_72450_a - b.field_72450_a;
        double y = a.field_72448_b - b.field_72448_b;
        double z = a.field_72449_c - b.field_72449_c;
        return z * z + (x * x + y * y);
    }
}

