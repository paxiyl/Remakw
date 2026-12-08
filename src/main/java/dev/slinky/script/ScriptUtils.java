package dev.slinky.script;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.block.Block;
import net.minecraft.block.BlockDoor;
import net.minecraft.block.BlockFence;
import net.minecraft.block.BlockFenceGate;
import net.minecraft.block.BlockTrapDoor;
import net.minecraft.block.material.Material;
import net.minecraft.client.gui.GuiScreen;
import net.minecraft.client.gui.GuiScreenBook;
import net.minecraft.client.renderer.GlStateManager;
import net.minecraft.client.renderer.RenderGlobal;
import net.minecraft.client.renderer.RenderHelper;
import net.minecraft.client.renderer.entity.RenderManager;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.init.Blocks;
import net.minecraft.item.EnumAction;
import net.minecraft.item.Item;
import net.minecraft.item.ItemBlock;
import net.minecraft.item.ItemAxe;
import net.minecraft.item.ItemStack;
import net.minecraft.item.ItemSword;
import net.minecraft.nbt.NBTTagList;
import net.minecraft.scoreboard.Score;
import net.minecraft.scoreboard.ScoreObjective;
import net.minecraft.scoreboard.ScorePlayerTeam;
import net.minecraft.scoreboard.Scoreboard;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.BlockPos;
import net.minecraft.util.EnumFacing;
import net.minecraft.util.MathHelper;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;
import org.lwjgl.opengl.GL11;

/** Helper functions behind the script API (ports of the OpenB4 utility methods the API relies on). */
public final class ScriptUtils implements Defaults {
    private ScriptUtils() {
    }

    // ---- directions -------------------------------------------------------------------------
    public enum MoveDirection {
        NONE(false), FORWARD(false), BACK(false), LEFT(false), RIGHT(false),
        FORWARD_LEFT(true), FORWARD_RIGHT(true), BACK_LEFT(true), BACK_RIGHT(true);

        public final boolean diagonal;

        MoveDirection(boolean diagonal) {
            this.diagonal = diagonal;
        }
    }

    public static MoveDirection direction(double forward, double strafe) {
        if (forward == 0.0) {
            return strafe == 0.0 ? MoveDirection.NONE : (strafe > 0.0 ? MoveDirection.LEFT : MoveDirection.RIGHT);
        }
        if (forward > 0.0) {
            return strafe == 0.0 ? MoveDirection.FORWARD : (strafe > 0.0 ? MoveDirection.FORWARD_LEFT : MoveDirection.FORWARD_RIGHT);
        }
        return strafe == 0.0 ? MoveDirection.BACK : (strafe > 0.0 ? MoveDirection.BACK_LEFT : MoveDirection.BACK_RIGHT);
    }

    public static MoveDirection direction() {
        return direction(mc.field_71439_g.field_71158_b.field_78900_b, mc.field_71439_g.field_71158_b.field_78902_a);
    }

    public static MoveDirection direction(float yaw) {
        float moveYaw = ScriptManager.host().movementYaw();
        if (yaw == moveYaw) {
            return direction();
        }
        double rad = Math.toRadians(yaw - moveYaw);
        double cos = Math.cos(rad);
        double sin = Math.sin(rad);
        double forward = mc.field_71439_g.field_71158_b.field_78900_b;
        double strafe = mc.field_71439_g.field_71158_b.field_78902_a;
        return direction(Math.round(forward * cos - strafe * sin), Math.round(forward * sin + strafe * cos));
    }

    public static boolean diagonalYaw() {
        float f = Math.abs(mc.field_71439_g.field_70177_z % 90.0f);
        return f > 10.0f && f < 80.0f;
    }

    public static boolean isDiagonal() {
        return diagonalYaw() || direction().diagonal;
    }

    // ---- movement ---------------------------------------------------------------------------
    public static float moveYaw(float yaw, float forward, float strafe) {
        float f4 = 1.0f;
        if (forward < 0.0f) {
            yaw += 180.0f;
            f4 = -0.5f;
        } else if (forward > 0.0f) {
            f4 = 0.5f;
        }
        if (strafe > 0.0f) {
            yaw -= 90.0f * f4;
        } else if (strafe < 0.0f) {
            yaw += 90.0f * f4;
        }
        return yaw;
    }

    public static float moveYaw(float yaw) {
        return moveYaw(yaw, mc.field_71439_g.field_71158_b.field_78900_b, mc.field_71439_g.field_71158_b.field_78902_a);
    }

    public static void setSpeed(double speed, float yaw) {
        if (speed == 0.0) {
            mc.field_71439_g.field_70179_y = 0.0;
            mc.field_71439_g.field_70159_w = 0.0;
            return;
        }
        yaw *= (float) Math.PI / 180;
        mc.field_71439_g.field_70159_w = -Math.sin(yaw) * speed;
        mc.field_71439_g.field_70179_y = Math.cos(yaw) * speed;
    }

    public static void setSpeed(double speed) {
        float yaw = mc.field_71439_g.field_70177_z;
        if (mc.field_71439_g.field_71158_b.field_78900_b < 0.0f) {
            yaw += 180.0f;
        }
        setSpeed(speed, yaw);
    }

    public static void strafe(double speed) {
        setSpeed(speed, moveYaw(ScriptManager.host().movementYaw()));
    }

    // ---- world queries ----------------------------------------------------------------------
    public static boolean isAirBelow(double x, double y, double z) {
        BlockPos pos = new BlockPos(x, y - (double) (y % 1.0 == 0.0 ? 1 : 0), z);
        return mc.field_71441_e.func_175623_d(pos);
    }

    public static boolean isAirBelow(Entity entity) {
        return isAirBelow(entity.field_70165_t, entity.field_70163_u, entity.field_70161_v);
    }

    public static Vec3 lookVector(float yaw, float pitch) {
        return ScriptUtil.lookVec(yaw, pitch);
    }

    public static MovingObjectPosition rayTraceFrom(double range, double x, double y, double z, float yaw, float pitch) {
        Vec3 from = new Vec3(x, y + (double) mc.field_71439_g.func_70047_e(), z);
        Vec3 dir = lookVector(yaw, pitch);
        Vec3 to = from.func_72441_c(dir.field_72450_a * range, dir.field_72448_b * range, dir.field_72449_c * range);
        return mc.field_71441_e.func_147447_a(from, to, false, false, false);
    }

    public static double heightAboveGround(double x, double y, double z) {
        MovingObjectPosition hit = rayTraceFrom(100.0, x, y, z, 0.0f, 90.0f);
        if (hit == null || hit.field_72313_a != MovingObjectPosition.MovingObjectType.BLOCK) {
            return -1.0;
        }
        BlockPos at = hit.func_178782_a();
        Block block = mc.field_71441_e.func_180495_p(at).func_177230_c();
        if (block.func_149688_o().func_76220_a() || block == Blocks.field_150404_cg || block == Blocks.field_150392_bi) {
            y -= block.func_149669_A();
        }
        return Math.max(y - (double) at.func_177956_o(), 0.0);
    }

    public static double heightAboveGround(Entity entity) {
        return heightAboveGround(entity.field_70165_t, entity.field_70163_u, entity.field_70161_v);
    }

    public static boolean clearLine(Vec3 from, Vec3 to) {
        MovingObjectPosition hit = mc.field_71441_e.func_147447_a(from, to, false, true, false);
        return hit == null || hit.field_72313_a != MovingObjectPosition.MovingObjectType.BLOCK;
    }

    public static boolean canSee(Entity entity) {
        Vec3 eyes = mc.field_71439_g.func_174824_e(1.0f);
        double x = entity.field_70165_t;
        double y = entity.field_70163_u;
        double z = entity.field_70161_v;
        double h = (double) entity.func_70047_e() - 0.2;
        if (clearLine(eyes, new Vec3(x + 0.3, y + h, z)) || clearLine(eyes, new Vec3(x - 0.3, y + h, z))
                || clearLine(eyes, new Vec3(x, y + h, z + 0.3)) || clearLine(eyes, new Vec3(x, y + h, z - 0.3))) {
            return true;
        }
        for (double d = (double) entity.func_70047_e() + 0.2; d > 0.0; d -= 0.2) {
            if (clearLine(eyes, new Vec3(x, y + d, z))) {
                return true;
            }
        }
        return false;
    }

    public static boolean isInteractable(Block block) {
        if (block == Blocks.field_150486_ae || block == Blocks.field_150447_bR || block == Blocks.field_150477_bB || block == Blocks.field_150460_al
                || block == Blocks.field_150470_am || block == Blocks.field_150462_ai || block == Blocks.field_150467_bQ || block == Blocks.field_150381_bn
                || block == Blocks.field_150382_bo || block == Blocks.field_150438_bZ || block == Blocks.field_150409_cd || block == Blocks.field_150367_z
                || block == Blocks.field_150324_C || block == Blocks.field_150442_at || block == Blocks.field_150430_aB || block == Blocks.field_150471_bO) {
            return true;
        }
        if (block instanceof BlockTrapDoor || block instanceof BlockFence || block instanceof BlockFenceGate) {
            return true;
        }
        return block instanceof BlockDoor && block != Blocks.field_150454_av;
    }

    public static boolean canPlaceBlock(ItemStack stack, double x, double y, double z, String face) {
        if (stack == null || !(stack.func_77973_b() instanceof ItemBlock) || mc.field_71441_e == null || mc.field_71439_g == null || face == null) {
            return false;
        }
        EnumFacing facing = null;
        for (EnumFacing candidate : EnumFacing.values()) {
            if (candidate.name().equalsIgnoreCase(face)) {
                facing = candidate;
            }
        }
        if (facing == null) {
            return false;
        }
        BlockPos pos = new BlockPos(Math.floor(x), Math.floor(y), Math.floor(z));
        return ((ItemBlock) stack.func_77973_b()).func_179222_a(mc.field_71441_e, pos, facing, mc.field_71439_g, stack);
    }

    // ---- registry names (vanilla API, so this also works without Forge) ----------------------
    public static String registryName(Item item) {
        Object name = item == null ? null : Item.field_150901_e.func_177774_c(item);
        return name == null ? "" : String.valueOf(name);
    }

    public static String registryName(Block block) {
        Object name = block == null ? null : Block.field_149771_c.func_177774_c(block);
        return name == null ? "" : String.valueOf(name);
    }

    // ---- rotations --------------------------------------------------------------------------
    public static float clampPitch(float pitch) {
        return MathHelper.func_76131_a(pitch, -90.0f, 90.0f);
    }

    public static float[] playerRotation() {
        return new float[]{mc.field_71439_g.field_70177_z, mc.field_71439_g.field_70125_A};
    }

    public static float[] currentRotation() {
        float[] last = ScriptManager.host().lastRotations();
        return last != null ? last : playerRotation();
    }

    public static float[] fromDelta(double dx, double dy, double dz) {
        double horizontal = Math.sqrt(dx * dx + dz * dz);
        float yaw = (float) (Math.atan2(dz, dx) * 57.29578F) - 90.0f;
        float pitch = (float) (-(Math.atan2(dy, horizontal) * 57.29578F));
        float[] current = currentRotation();
        yaw = current[0] + MathHelper.func_76142_g(yaw - current[0]);
        pitch = clampPitch(current[1] + MathHelper.func_76142_g(pitch - current[1]));
        return new float[]{yaw, pitch};
    }

    public static float[] fixSensitivity(float yaw, float pitch, float lastYaw, float lastPitch) {
        float f5 = yaw - lastYaw;
        float f7 = pitch - lastPitch;
        float f8 = mc.field_71474_y.field_74341_c * 0.6f + 0.2f;
        double step = (double) (f8 * f8 * f8) * 1.2;
        float yawStep = (float) ((double) Math.round((double) f5 / step) * step);
        float pitchStep = (float) ((double) Math.round((double) f7 / step) * step);
        return new float[]{lastYaw + yawStep, clampPitch(lastPitch + pitchStep)};
    }

    public static float[] toPosition(double x, double y, double z) {
        return fromDelta(x - mc.field_71439_g.field_70165_t, y - (mc.field_71439_g.field_70163_u + (double) mc.field_71439_g.func_70047_e()), z - mc.field_71439_g.field_70161_v);
    }

    public static float[] toPositionFixed(double x, double y, double z, float lastYaw, float lastPitch) {
        float[] r = toPosition(x, y, z);
        return fixSensitivity(r[0], r[1], lastYaw, lastPitch);
    }

    public static float[] toBlock(BlockPos pos, EnumFacing facing) {
        double dx = (double) pos.func_177958_n() + 0.45 - mc.field_71439_g.field_70165_t;
        double dy = (double) pos.func_177956_o() + 0.45 - (mc.field_71439_g.field_70163_u + (double) mc.field_71439_g.func_70047_e());
        double dz = (double) pos.func_177952_p() + 0.45 - mc.field_71439_g.field_70161_v;
        if (facing != null) {
            dx += (double) facing.func_176730_m().func_177958_n() * 0.5;
            dy += (double) facing.func_176730_m().func_177956_o() * 0.5;
            dz += (double) facing.func_176730_m().func_177952_p() * 0.5;
        }
        return fromDelta(dx, dy, dz);
    }

    public static float[] toBlockFixed(BlockPos pos, EnumFacing facing, float lastYaw, float lastPitch) {
        float[] r = toBlock(pos, facing);
        return fixSensitivity(r[0], r[1], lastYaw, lastPitch);
    }

    public static float[] toEntityBox(Entity entity) {
        if (entity == null) {
            return null;
        }
        float border = entity.func_70111_Y();
        AxisAlignedBB box = entity.func_174813_aQ().func_72314_b(border, border, border);
        Vec3 eyes = mc.field_71439_g.func_174824_e(1.0f);
        if (box.func_72318_a(eyes)) {
            return new float[]{mc.field_71439_g.field_70177_z, mc.field_71439_g.field_70125_A};
        }
        double cx = (box.field_72340_a + box.field_72336_d) / 2.0;
        double cy = box.field_72338_b + (box.field_72337_e - box.field_72338_b) * 0.825;
        double cz = (box.field_72339_c + box.field_72334_f) / 2.0;
        return fromDelta(cx - eyes.field_72450_a, cy - eyes.field_72448_b, cz - eyes.field_72449_c);
    }

    public static float[] toEntityFixed(Entity entity, float lastYaw, float lastPitch) {
        float[] r = toEntityBox(entity);
        return r == null ? null : fixSensitivity(r[0], r[1], lastYaw, lastPitch);
    }

    // ---- items / players --------------------------------------------------------------------
    public static boolean isWeapon(ItemStack stack) {
        if (stack == null) {
            return false;
        }
        Item item = stack.func_77973_b();
        return item instanceof ItemSword || item instanceof ItemAxe;
    }

    public static boolean holdingWeapon(EntityLivingBase entity) {
        return isWeapon(entity.func_70694_bm());
    }

    public static boolean isEating(EntityPlayer player) {
        if (mc.field_71439_g.func_71039_bw() && player.func_71011_bu() != null) {
            EnumAction action = player.func_71011_bu().func_77973_b().func_77661_b(player.func_71011_bu());
            return action == EnumAction.EAT || action == EnumAction.DRINK;
        }
        return false;
    }

    public static String screenName(GuiScreen screen) {
        return screen == null ? "" : screen.getClass().getSimpleName();
    }

    public static List<String> bookPages() {
        if (mc.field_71462_r instanceof GuiScreenBook) {
            try {
                Field field = null;
                for (String name : new String[]{"bookPages", "field_146483_y"}) {
                    try {
                        field = GuiScreenBook.class.getDeclaredField(name);
                        break;
                    } catch (NoSuchFieldException ignored) {
                    }
                }
                if (field != null) {
                    field.setAccessible(true);
                    NBTTagList pages = (NBTTagList) field.get(mc.field_71462_r);
                    if (pages != null) {
                        ArrayList<String> list = new ArrayList<String>();
                        for (int i = 0; i < pages.func_74745_c(); ++i) {
                            list.add(pages.func_150307_f(i));
                        }
                        return list;
                    }
                }
            } catch (Exception ignored) {
            }
        }
        return null;
    }

    public static List<String> sidebarLines() {
        ArrayList<String> lines = new ArrayList<String>();
        if (mc.field_71441_e == null) {
            return lines;
        }
        Scoreboard board = mc.field_71441_e.func_96441_U();
        ScoreObjective objective = board == null ? null : board.func_96539_a(1);
        if (objective == null) {
            return lines;
        }
        java.util.Collection<Score> scores = board.func_96534_i(objective);
        ArrayList<Score> list = new ArrayList<Score>();
        for (Score score : scores) {
            if (score.func_96653_e() != null && !score.func_96653_e().startsWith("#")) {
                list.add(score);
            }
        }
        if (list.size() > 15) {
            list = new ArrayList<Score>(list.subList(list.size() - 15, list.size()));
        }
        for (int i = list.size() - 1; i >= 0; --i) {
            Score score = list.get(i);
            ScorePlayerTeam team = board.func_96509_i(score.func_96653_e());
            lines.add(ScorePlayerTeam.func_96667_a(team, score.func_96653_e()));
        }
        return lines;
    }

    // ---- rendering --------------------------------------------------------------------------
    public static void blockBox(int x, int y, int z, float minX, float minY, float minZ, float maxX, float maxY, float maxZ, int argb, boolean outline, boolean shade) {
        RenderManager rm = mc.func_175598_ae();
        double dx = (double) x - rm.field_78730_l;
        double dy = (double) y - rm.field_78731_m;
        double dz = (double) z - rm.field_78728_n;
        GL11.glBlendFunc(770, 771);
        GL11.glEnable(3042);
        GL11.glDisable(3553);
        GL11.glDisable(2929);
        GL11.glDepthMask(false);
        float a = (float) (argb >> 24 & 0xFF) / 255.0f;
        float r = (float) (argb >> 16 & 0xFF) / 255.0f;
        float g = (float) (argb >> 8 & 0xFF) / 255.0f;
        float b = (float) (argb & 0xFF) / 255.0f;
        AxisAlignedBB bb = new AxisAlignedBB(dx + (double) minX, dy + (double) minY, dz + (double) minZ, dx + (double) maxX, dy + (double) maxY, dz + (double) maxZ);
        if (outline) {
            GlStateManager.func_179131_c(r, g, b, a);
            GL11.glEnable(2848);
            GL11.glLineWidth(2.0f);
            RenderGlobal.func_181561_a(bb);
            GL11.glDisable(2848);
        }
        if (shade) {
            GlStateManager.func_179131_c(r, g, b, 0.42f);
            GL11.glBegin(7);
            double[][] faces = {
                {bb.field_72340_a, bb.field_72338_b, bb.field_72339_c, bb.field_72336_d, bb.field_72338_b, bb.field_72339_c, bb.field_72336_d, bb.field_72338_b, bb.field_72334_f, bb.field_72340_a, bb.field_72338_b, bb.field_72334_f},
                {bb.field_72340_a, bb.field_72337_e, bb.field_72339_c, bb.field_72340_a, bb.field_72337_e, bb.field_72334_f, bb.field_72336_d, bb.field_72337_e, bb.field_72334_f, bb.field_72336_d, bb.field_72337_e, bb.field_72339_c},
                {bb.field_72340_a, bb.field_72338_b, bb.field_72339_c, bb.field_72340_a, bb.field_72337_e, bb.field_72339_c, bb.field_72336_d, bb.field_72337_e, bb.field_72339_c, bb.field_72336_d, bb.field_72338_b, bb.field_72339_c},
                {bb.field_72340_a, bb.field_72338_b, bb.field_72334_f, bb.field_72336_d, bb.field_72338_b, bb.field_72334_f, bb.field_72336_d, bb.field_72337_e, bb.field_72334_f, bb.field_72340_a, bb.field_72337_e, bb.field_72334_f},
                {bb.field_72340_a, bb.field_72338_b, bb.field_72339_c, bb.field_72340_a, bb.field_72338_b, bb.field_72334_f, bb.field_72340_a, bb.field_72337_e, bb.field_72334_f, bb.field_72340_a, bb.field_72337_e, bb.field_72339_c},
                {bb.field_72336_d, bb.field_72338_b, bb.field_72339_c, bb.field_72336_d, bb.field_72337_e, bb.field_72339_c, bb.field_72336_d, bb.field_72337_e, bb.field_72334_f, bb.field_72336_d, bb.field_72338_b, bb.field_72334_f}};
            for (double[] face : faces) {
                for (int i = 0; i < 12; i += 3) {
                    GL11.glVertex3d(face[i], face[i + 1], face[i + 2]);
                }
            }
            GL11.glEnd();
        }
        GlStateManager.func_179131_c(1.0f, 1.0f, 1.0f, 1.0f);
        GL11.glEnable(3553);
        GL11.glEnable(2929);
        GL11.glDepthMask(true);
        GL11.glDisable(3042);
    }

    /** Rounded rectangle from (x, y) to (x2, y2); drawn as a triangle fan (no shader needed). */
    public static void roundedRect(float x, float y, float x2, float y2, float radius, int argb) {
        float a = (float) (argb >> 24 & 0xFF) / 255.0f;
        float r = (float) (argb >> 16 & 0xFF) / 255.0f;
        float g = (float) (argb >> 8 & 0xFF) / 255.0f;
        float b = (float) (argb & 0xFF) / 255.0f;
        float rad = Math.max(0.0f, Math.min(radius, Math.min((x2 - x) / 2.0f, (y2 - y) / 2.0f)));
        GlStateManager.func_179147_l();
        GlStateManager.func_179090_x();
        GlStateManager.func_179112_b(770, 771);
        GlStateManager.func_179131_c(r, g, b, a);
        GL11.glBegin(6);
        GL11.glVertex2f((x + x2) / 2.0f, (y + y2) / 2.0f);
        float[][] corners = {{x2 - rad, y + rad, 270.0f}, {x2 - rad, y2 - rad, 0.0f}, {x + rad, y2 - rad, 90.0f}, {x + rad, y + rad, 180.0f}};
        for (float[] c : corners) {
            for (int i = 0; i <= 12; ++i) {
                double angle = Math.toRadians(c[2] + (double) i * 90.0 / 12.0);
                GL11.glVertex2f((float) ((double) c[0] + Math.cos(angle) * (double) rad), (float) ((double) c[1] + Math.sin(angle) * (double) rad));
            }
        }
        GL11.glVertex2f(x2 - rad, y);
        GL11.glEnd();
        GlStateManager.func_179098_w();
        GlStateManager.func_179131_c(1.0f, 1.0f, 1.0f, 1.0f);
        GlStateManager.func_179084_k();
    }

    public static void drawItem(ItemStack stack, float x, float y) {
        if (stack == null || stack.func_77973_b() == null) {
            return;
        }
        RenderHelper.func_74520_c();
        mc.func_175599_af().func_180450_b(stack, (int) x, (int) y);
        RenderHelper.func_74518_a();
        GlStateManager.func_179140_f();
    }
}
