package dev.slinky.module.augustus;

import dev.slinky.client.MinecraftFields;
import java.util.List;
import net.minecraft.block.Block;
import net.minecraft.client.entity.EntityPlayerSP;
import net.minecraft.potion.Potion;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.BlockPos;
import net.minecraft.util.MathHelper;
import net.minecraft.world.World;

/**
 * Port of the position part of OpenAugustus {@code PlayerUtil.predictPlayerPosition(0, player, yaw)}: one tick of
 * vanilla ground/air movement (input, jump, friction, sneak edge protection, collisions, step-up) with the move
 * direction forced to {@code yaw}. KBDisplacement uses it to see where the player would stand while looking along the
 * displaced yaw. The velocity/fall bookkeeping Augustus does after the position is not needed and not ported.
 */
public final class PlayerMotion {
    private PlayerMotion() {
    }

    public static double[] predictPosition(EntityPlayerSP player, World world, float yaw) {
        double x = player.field_70165_t;
        double y = player.field_70163_u;
        double z = player.field_70161_v;
        double motionX = player.field_70159_w;
        double motionY = player.field_70181_x;
        double motionZ = player.field_70179_y;
        boolean jump = player.field_71158_b.field_78901_c;
        int jumpTicks = MinecraftFields.jumpTicks((net.minecraft.entity.EntityLivingBase)player);
        boolean onGround = player.field_70122_E;
        float moveStrafe = player.field_71158_b.field_78902_a;
        float moveForward = player.field_71158_b.field_78900_b;
        AxisAlignedBB box = player.func_174813_aQ();
        boolean sprinting = player.func_70051_ag();
        if (player.func_71039_bw() && !player.func_70115_ae()) {
            moveStrafe *= 0.2f;
            moveForward *= 0.2f;
        }
        if (jumpTicks > 0) {
            --jumpTicks;
        }
        if (Math.abs(motionX) < 0.005) {
            motionX = 0.0;
        }
        if (Math.abs(motionY) < 0.005) {
            motionY = 0.0;
        }
        if (Math.abs(motionZ) < 0.005) {
            motionZ = 0.0;
        }
        if (jump) {
            if (onGround && jumpTicks == 0) {
                motionY = 0.42f;
                if (player.func_70644_a(Potion.field_76430_j)) {
                    motionY += (double)((float)(player.func_70660_b(Potion.field_76430_j).func_76458_c() + 1) * 0.1f);
                }
                if (sprinting) {
                    float rad = yaw * 0.017453292f;
                    motionX -= (double)(MathHelper.func_76126_a(rad) * 0.2f);
                    motionZ += (double)(MathHelper.func_76134_b(rad) * 0.2f);
                }
            }
        }
        moveStrafe *= 0.98f;
        moveForward *= 0.98f;
        float friction = 0.91f;
        if (onGround) {
            friction = PlayerMotion.slipperiness(world, x, y, z) * 0.91f;
        }
        float drive = 0.16277136f / (friction * friction * friction);
        float speed = onGround ? player.func_70689_ay() * drive : player.field_70747_aH;
        float sq = moveStrafe * moveStrafe + moveForward * moveForward;
        if (sq >= 1.0E-4f) {
            sq = MathHelper.func_76129_c(sq);
            if (sq < 1.0f) {
                sq = 1.0f;
            }
            sq = speed / sq;
            moveStrafe *= sq;
            moveForward *= sq;
            float sin = MathHelper.func_76126_a(yaw * 3.1415927f / 180.0f);
            float cos = MathHelper.func_76134_b(yaw * 3.1415927f / 180.0f);
            motionX += (double)(moveStrafe * cos - moveForward * sin);
            motionZ += (double)(moveForward * cos + moveStrafe * sin);
        }
        double dx = motionX;
        double dy = motionY;
        double dz = motionZ;
        double stepX = motionX;
        double stepZ = motionZ;
        if (onGround && player.func_70093_af()) {
            double edge = 0.05;
            while (dx != 0.0 && world.func_72945_a((net.minecraft.entity.Entity)player, box.func_72317_d(dx, -1.0, 0.0)).isEmpty()) {
                dx = dx < edge && dx >= -edge ? 0.0 : (dx > 0.0 ? dx - edge : dx + edge);
                stepX = dx;
            }
            while (dz != 0.0 && world.func_72945_a((net.minecraft.entity.Entity)player, box.func_72317_d(0.0, -1.0, dz)).isEmpty()) {
                dz = dz < edge && dz >= -edge ? 0.0 : (dz > 0.0 ? dz - edge : dz + edge);
                stepZ = dz;
            }
            while (dx != 0.0 && dz != 0.0 && world.func_72945_a((net.minecraft.entity.Entity)player, box.func_72317_d(dx, -1.0, dz)).isEmpty()) {
                dx = dx < edge && dx >= -edge ? 0.0 : (dx > 0.0 ? dx - edge : dx + edge);
                stepX = dx;
                dz = dz < edge && dz >= -edge ? 0.0 : (dz > 0.0 ? dz - edge : dz + edge);
                stepZ = dz;
            }
        }
        List<?> list = world.func_72945_a((net.minecraft.entity.Entity)player, box.func_72321_a(dx, motionY, dz));
        AxisAlignedBB start = box;
        for (Object o : list) {
            dy = ((AxisAlignedBB)o).func_72323_b(box, dy);
        }
        box = box.func_72317_d(0.0, dy, 0.0);
        boolean grounded = onGround || motionY != dy && motionY < 0.0;
        for (Object o : list) {
            dx = ((AxisAlignedBB)o).func_72316_a(box, dx);
        }
        box = box.func_72317_d(dx, 0.0, 0.0);
        for (Object o : list) {
            dz = ((AxisAlignedBB)o).func_72322_c(box, dz);
        }
        box = box.func_72317_d(0.0, 0.0, dz);
        float stepHeight = player.field_70138_W;
        if (stepHeight > 0.0f && grounded && (stepX != dx || stepZ != dz)) {
            double keepX = dx;
            double keepY = dy;
            double keepZ = dz;
            AxisAlignedBB keepBox = box;
            dy = (double)stepHeight;
            List<?> up = world.func_72945_a((net.minecraft.entity.Entity)player, start.func_72321_a(stepX, dy, stepZ));
            AxisAlignedBB flat = start.func_72321_a(stepX, 0.0, stepZ);
            double rise = dy;
            for (Object o : up) {
                rise = ((AxisAlignedBB)o).func_72323_b(flat, rise);
            }
            AxisAlignedBB a = start.func_72317_d(0.0, rise, 0.0);
            double ax = stepX;
            for (Object o : up) {
                ax = ((AxisAlignedBB)o).func_72316_a(a, ax);
            }
            a = a.func_72317_d(ax, 0.0, 0.0);
            double az = stepZ;
            for (Object o : up) {
                az = ((AxisAlignedBB)o).func_72322_c(a, az);
            }
            a = a.func_72317_d(0.0, 0.0, az);
            AxisAlignedBB b = start;
            double rise2 = dy;
            for (Object o : up) {
                rise2 = ((AxisAlignedBB)o).func_72323_b(b, rise2);
            }
            b = b.func_72317_d(0.0, rise2, 0.0);
            double bx = stepX;
            for (Object o : up) {
                bx = ((AxisAlignedBB)o).func_72316_a(b, bx);
            }
            b = b.func_72317_d(bx, 0.0, 0.0);
            double bz = stepZ;
            for (Object o : up) {
                bz = ((AxisAlignedBB)o).func_72322_c(b, bz);
            }
            b = b.func_72317_d(0.0, 0.0, bz);
            if (ax * ax + az * az > bx * bx + bz * bz) {
                dx = ax;
                dz = az;
                dy = -rise;
                box = a;
            } else {
                dx = bx;
                dz = bz;
                dy = -rise2;
                box = b;
            }
            for (Object o : up) {
                dy = ((AxisAlignedBB)o).func_72323_b(box, dy);
            }
            box = box.func_72317_d(0.0, dy, 0.0);
            if (keepX * keepX + keepZ * keepZ >= dx * dx + dz * dz) {
                dx = keepX;
                dy = keepY;
                dz = keepZ;
                box = keepBox;
            }
        }
        return new double[]{(box.field_72340_a + box.field_72336_d) / 2.0, box.field_72338_b, (box.field_72339_c + box.field_72334_f) / 2.0};
    }

    private static float slipperiness(World world, double x, double y, double z) {
        Block block = world.func_180495_p(new BlockPos(MathHelper.func_76128_c(x), MathHelper.func_76128_c(y) - 1, MathHelper.func_76128_c(z))).func_177230_c();
        return block.field_149765_K;
    }
}
