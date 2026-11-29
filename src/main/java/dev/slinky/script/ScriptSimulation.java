package dev.slinky.script;

import java.util.List;
import net.minecraft.block.Block;
import net.minecraft.client.entity.EntityPlayerSP;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.BlockPos;
import net.minecraft.util.MathHelper;

/**
 * One-tick walking simulation of the local player (ground physics, collisions, step-up, sneak edge safety).
 * Used by the script API's Simulation class; mirrors vanilla 1.8.9 EntityLivingBase/Entity movement code.
 */
public final class ScriptSimulation implements Defaults {
    private double x;
    private double y;
    private double z;
    private double motionX;
    private double motionY;
    private double motionZ;
    private AxisAlignedBB box;
    private boolean onGround;
    private boolean sneaking;
    private float forward;
    private float strafe;
    private final float yaw;
    private final float speed;
    private final float airFactor;
    private final float stepHeight;

    private ScriptSimulation(EntityPlayerSP player) {
        this.x = player.field_70165_t;
        this.y = player.field_70163_u;
        this.z = player.field_70161_v;
        this.motionX = player.field_70159_w;
        this.motionY = player.field_70181_x;
        this.motionZ = player.field_70179_y;
        this.box = player.func_174813_aQ();
        this.onGround = player.field_70122_E;
        this.sneaking = player.func_70093_af();
        this.forward = player.field_71158_b.field_78900_b;
        this.strafe = player.field_71158_b.field_78902_a;
        this.yaw = ScriptHooks.movementYaw();
        this.speed = player.func_70689_ay();
        this.airFactor = player.field_70747_aH;
        this.stepHeight = player.field_70138_W;
    }

    /** @return a simulation seeded from the player's current state, or null when not in a world */
    public static ScriptSimulation create() {
        if (mc.field_71439_g == null || mc.field_71441_e == null) {
            return null;
        }
        return new ScriptSimulation(mc.field_71439_g);
    }

    public void setForward(float value) {
        this.forward = value;
    }

    public void setStrafe(float value) {
        this.strafe = value;
    }

    public void setSneak(boolean value) {
        this.sneaking = value;
    }

    public double[] position() {
        return new double[]{this.x, this.y, this.z};
    }

    private float slip() {
        BlockPos below = new BlockPos(MathHelper.func_76128_c(this.x), MathHelper.func_76128_c(this.box.field_72338_b) - 1, MathHelper.func_76128_c(this.z));
        Block block = mc.field_71441_e.func_180495_p(below).func_177230_c();
        return block.field_149765_K * 0.91f;
    }

    public void tick() {
        if (Math.abs(this.motionX) < 0.005) {
            this.motionX = 0.0;
        }
        if (Math.abs(this.motionY) < 0.005) {
            this.motionY = 0.0;
        }
        if (Math.abs(this.motionZ) < 0.005) {
            this.motionZ = 0.0;
        }
        float f4 = 0.91f;
        if (this.onGround) {
            f4 = this.slip();
        }
        float f = 0.16277136f / (f4 * f4 * f4);
        float friction = this.onGround ? this.speed * f : this.airFactor;
        this.moveFlying(this.strafe, this.forward, friction);
        f4 = 0.91f;
        if (this.onGround) {
            f4 = this.slip();
        }
        this.move(this.motionX, this.motionY, this.motionZ);
        this.motionY -= 0.08;
        this.motionY *= 0.98;
        this.motionX *= (double) f4;
        this.motionZ *= (double) f4;
    }

    private void moveFlying(float strafe, float forward, float friction) {
        float f = strafe * strafe + forward * forward;
        if (f >= 1.0E-4f) {
            if ((f = MathHelper.func_76129_c(f)) < 1.0f) {
                f = 1.0f;
            }
            f = friction / f;
            float sin = MathHelper.func_76126_a(this.yaw * (float) Math.PI / 180.0f);
            float cos = MathHelper.func_76134_b(this.yaw * (float) Math.PI / 180.0f);
            this.motionX += (double) ((strafe *= f) * cos - (forward *= f) * sin);
            this.motionZ += (double) (forward * cos + strafe * sin);
        }
    }

    private List<AxisAlignedBB> boxes(AxisAlignedBB area) {
        return mc.field_71441_e.func_72945_a(mc.field_71439_g, area);
    }

    private void move(double mx, double my, double mz) {
        double d3 = mx;
        double d4 = my;
        double d5 = mz;
        boolean safeWalk = this.onGround && this.sneaking;
        if (safeWalk) {
            double d6 = 0.05;
            while (mx != 0.0 && this.boxes(this.box.func_72317_d(mx, -1.0, 0.0)).isEmpty()) {
                if (mx < d6 && mx >= -d6) {
                    mx = 0.0;
                } else if (mx > 0.0) {
                    mx -= d6;
                } else {
                    mx += d6;
                }
                d3 = mx;
            }
            while (mz != 0.0 && this.boxes(this.box.func_72317_d(0.0, -1.0, mz)).isEmpty()) {
                if (mz < d6 && mz >= -d6) {
                    mz = 0.0;
                } else if (mz > 0.0) {
                    mz -= d6;
                } else {
                    mz += d6;
                }
                d5 = mz;
            }
            while (mx != 0.0 && mz != 0.0 && this.boxes(this.box.func_72317_d(mx, -1.0, mz)).isEmpty()) {
                if (mx < d6 && mx >= -d6) {
                    mx = 0.0;
                } else if (mx > 0.0) {
                    mx -= d6;
                } else {
                    mx += d6;
                }
                d3 = mx;
                if (mz < d6 && mz >= -d6) {
                    mz = 0.0;
                } else if (mz > 0.0) {
                    mz -= d6;
                } else {
                    mz += d6;
                }
                d5 = mz;
            }
        }
        List<AxisAlignedBB> list = this.boxes(this.box.func_72321_a(mx, my, mz));
        AxisAlignedBB original = this.box;
        AxisAlignedBB bb = original;
        for (AxisAlignedBB other : list) {
            my = other.func_72323_b(bb, my);
        }
        bb = bb.func_72317_d(0.0, my, 0.0);
        boolean flag1 = this.onGround || d4 != my && d4 < 0.0;
        for (AxisAlignedBB other : list) {
            mx = other.func_72316_a(bb, mx);
        }
        bb = bb.func_72317_d(mx, 0.0, 0.0);
        for (AxisAlignedBB other : list) {
            mz = other.func_72322_c(bb, mz);
        }
        bb = bb.func_72317_d(0.0, 0.0, mz);
        if (this.stepHeight > 0.0f && flag1 && (d3 != mx || d5 != mz)) {
            double d11 = mx;
            double d7 = my;
            double d8 = mz;
            AxisAlignedBB moved = bb;
            bb = original;
            my = (double) this.stepHeight;
            List<AxisAlignedBB> list1 = this.boxes(bb.func_72321_a(d3, my, d5));
            AxisAlignedBB a4 = bb;
            AxisAlignedBB a5 = a4.func_72321_a(d3, 0.0, d5);
            double d9 = my;
            for (AxisAlignedBB other : list1) {
                d9 = other.func_72323_b(a5, d9);
            }
            a4 = a4.func_72317_d(0.0, d9, 0.0);
            double d15 = d3;
            for (AxisAlignedBB other : list1) {
                d15 = other.func_72316_a(a4, d15);
            }
            a4 = a4.func_72317_d(d15, 0.0, 0.0);
            double d16 = d5;
            for (AxisAlignedBB other : list1) {
                d16 = other.func_72322_c(a4, d16);
            }
            a4 = a4.func_72317_d(0.0, 0.0, d16);
            AxisAlignedBB a14 = bb;
            double d17 = my;
            for (AxisAlignedBB other : list1) {
                d17 = other.func_72323_b(a14, d17);
            }
            a14 = a14.func_72317_d(0.0, d17, 0.0);
            double d18 = d3;
            for (AxisAlignedBB other : list1) {
                d18 = other.func_72316_a(a14, d18);
            }
            a14 = a14.func_72317_d(d18, 0.0, 0.0);
            double d19 = d5;
            for (AxisAlignedBB other : list1) {
                d19 = other.func_72322_c(a14, d19);
            }
            a14 = a14.func_72317_d(0.0, 0.0, d19);
            double d20 = d15 * d15 + d16 * d16;
            double d10 = d18 * d18 + d19 * d19;
            if (d20 > d10) {
                mx = d15;
                mz = d16;
                my = -d9;
                bb = a4;
            } else {
                mx = d18;
                mz = d19;
                my = -d17;
                bb = a14;
            }
            for (AxisAlignedBB other : list1) {
                my = other.func_72323_b(bb, my);
            }
            bb = bb.func_72317_d(0.0, my, 0.0);
            if (d11 * d11 + d8 * d8 >= mx * mx + mz * mz) {
                mx = d11;
                my = d7;
                mz = d8;
                bb = moved;
            }
        }
        this.box = bb;
        this.x = (bb.field_72340_a + bb.field_72336_d) / 2.0;
        this.y = bb.field_72338_b;
        this.z = (bb.field_72339_c + bb.field_72334_f) / 2.0;
        boolean collidedVertically = d4 != my;
        this.onGround = collidedVertically && d4 < 0.0;
        if (d3 != mx) {
            this.motionX = 0.0;
        }
        if (d5 != mz) {
            this.motionZ = 0.0;
        }
        if (d4 != my) {
            this.motionY = 0.0;
        }
    }
}
