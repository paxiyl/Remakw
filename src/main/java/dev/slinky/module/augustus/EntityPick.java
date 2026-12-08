package dev.slinky.module.augustus;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.client.entity.EntityPlayerSP;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.MathHelper;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;
import net.minecraft.world.World;

/**
 * Geometry helpers of OpenAugustus {@code RayTraceUtil.rayTraceEntity} and {@code RotationUtil.getNearestPointOnEntityAt}
 * as used by KBDisplacement.
 */
public final class EntityPick {
    private EntityPick() {
    }

    /**
     * Augustus {@code rayTraceEntity(1.0F, rotation, reach, border)} (= {@code rayTraceCustom} with block reach 4.5, no
     * partial ticks): the entity a ray at {@code yaw/pitch} from the player's eyes hits within {@code reach}, provided no
     * block is closer. Returns {@code null} for a block hit or a miss.
     */
    public static Entity pick(Minecraft mc, float yaw, float pitch, double reach, double border) {
        EntityPlayerSP player = mc.field_71439_g;
        World world = mc.field_71441_e;
        if (player == null || world == null) {
            return null;
        }
        double blockReach = Math.max(4.5, reach);
        double eyeX = player.field_70165_t;
        double eyeY = player.field_70163_u + (double)player.func_70047_e();
        double eyeZ = player.field_70161_v;
        Vec3 eyes = new Vec3(eyeX, eyeY, eyeZ);
        float cosYaw = MathHelper.func_76134_b(-yaw * ((float)Math.PI / 180) - (float)Math.PI);
        float sinYaw = MathHelper.func_76126_a(-yaw * ((float)Math.PI / 180) - (float)Math.PI);
        float cosPitch = -MathHelper.func_76134_b(-pitch * ((float)Math.PI / 180));
        float sinPitch = MathHelper.func_76126_a(-pitch * ((float)Math.PI / 180));
        double dirX = (double)(sinYaw * cosPitch);
        double dirY = (double)sinPitch;
        double dirZ = (double)(cosYaw * cosPitch);
        Vec3 blockEnd = eyes.func_72441_c(dirX * blockReach, dirY * blockReach, dirZ * blockReach);
        MovingObjectPosition block = world.func_147447_a(eyes, blockEnd, false, false, true);
        double blockDistance = blockReach;
        boolean limited = false;
        if (mc.field_71442_b.func_78749_i()) {
            blockReach = 6.0;
            blockDistance = 6.0;
        } else if (blockReach > 3.0) {
            limited = true;
        }
        if (block != null) {
            blockDistance = block.field_72307_f.func_72438_d(eyes);
        }
        blockReach = Math.max(blockReach, reach);
        Vec3 end = eyes.func_72441_c(dirX * blockReach, dirY * blockReach, dirZ * blockReach);
        List<?> raw = world.func_72839_b((Entity)player, player.func_174813_aQ().func_72321_a(dirX * blockReach, dirY * blockReach, dirZ * blockReach).func_72314_b(1.0, 1.0, 1.0));
        List<Entity> candidates = new ArrayList<Entity>();
        for (Object o : raw) {
            Entity e = (Entity)o;
            if (e instanceof EntityPlayer && ((EntityPlayer)e).func_175149_v() || !e.func_70067_L()) continue;
            candidates.add(e);
        }
        Entity found = null;
        Vec3 foundVec = null;
        double best = blockDistance;
        for (Entity e : candidates) {
            float grow = (float)((double)e.func_70111_Y() + border);
            AxisAlignedBB box = e.func_174813_aQ().func_72314_b((double)grow, (double)grow, (double)grow);
            MovingObjectPosition hit = box.func_72327_a(eyes, end);
            if (box.func_72318_a(eyes)) {
                if (best >= 0.0) {
                    found = e;
                    foundVec = hit == null ? eyes : hit.field_72307_f;
                    best = 0.0;
                }
            } else if (hit != null) {
                double distance = eyes.func_72438_d(hit.field_72307_f);
                if (distance < best || best == 0.0) {
                    if (e != player.field_70154_o) {
                        found = e;
                        foundVec = hit.field_72307_f;
                        best = distance;
                    } else if (best == 0.0) {
                        found = e;
                        foundVec = hit.field_72307_f;
                    }
                }
            }
        }
        if (found != null && limited && eyes.func_72438_d(foundVec) > reach) {
            return null;
        }
        return found != null && (best < blockDistance || block == null) ? found : null;
    }

    /**
     * Augustus {@code getNearestPointOnEntityAt(eye, entity, predicted)}: the point of the entity's hit box, as if it stood
     * at {@code (x, y, z)}, that is closest to {@code eye}. Augustus builds the box with the <em>local player's</em> height.
     */
    public static double[] nearestPointAt(double eyeX, double eyeY, double eyeZ, EntityLivingBase entity, double playerHeight, double x, double y, double z) {
        float half = entity.field_70130_N / 2.0f;
        float border = entity.func_70111_Y();
        double minX = x - (double)half - (double)border;
        double minY = y - (double)border;
        double minZ = z - (double)half - (double)border;
        double maxX = x + (double)half + (double)border;
        double maxY = y + playerHeight + (double)border;
        double maxZ = z + (double)half + (double)border;
        return new double[]{Math.max(minX, Math.min(maxX, eyeX)), Math.max(minY, Math.min(maxY, eyeY)), Math.max(minZ, Math.min(maxZ, eyeZ))};
    }
}
