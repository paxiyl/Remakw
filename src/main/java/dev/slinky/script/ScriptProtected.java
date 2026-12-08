package dev.slinky.script;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.block.Block;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.item.ItemStack;
import net.minecraft.network.Packet;
import net.minecraft.util.BlockPos;
import net.minecraft.util.EnumFacing;

/**
 * Slinky's implementation of everything the script API (ScriptApi through ScriptBridge) asks the client to do.
 * Method names and signatures match OpenB4's ScriptProtected one for one; features Slinky does not have
 * answer with the neutral value (false, null, 0) instead of failing.
 */
public class ScriptProtected implements Defaults {
    private static ScriptHost host() {
        return ScriptManager.host();
    }

    public static boolean canSeeEntity(Entity entity) {
        return ScriptUtils.canSee(entity);
    }

    public static void addEnemy(String string) {
        host().addEnemy(string);
    }

    /** Post-processing shaders are not part of Slinky; the capture/apply pair is a harmless no-op. */
    public static void applyBloom(int n, float f) {
    }

    public static String stripString(String string) {
        return ScriptChat.strip(string);
    }

    public static void setTimer(float f) {
        host().setTimer(f);
    }

    public static String getMode() {
        return "";
    }

    public static void setButton(String string, String string2, boolean bl) {
        host().setButton(string, string2, bl);
    }

    public static BlockPos getWhitelistedBedPos() {
        return null;
    }

    public static Map<String, List<String>> getCategories() {
        return Collections.unmodifiableMap(host().categories());
    }

    public static int getUID() {
        try {
            return Integer.parseInt(host().uid());
        } catch (NumberFormatException numberFormatException) {
            return -1;
        }
    }

    public static Entity getLagRangeTarget() {
        return host().target("Lag Range");
    }

    public static boolean isHoldingWeapon(EntityLivingBase entityLivingBase) {
        return ScriptUtils.holdingWeapon(entityLivingBase);
    }

    public static boolean isTowering() {
        return host().isTowering();
    }

    public static void roundedRect(float f, float f2, float f3, float f4, float f5, int n) {
        ScriptUtils.roundedRect(f, f2, f3, f4, f5, n);
    }

    public static List<String> getSidebarLines() {
        return ScriptUtils.sidebarLines();
    }

    public static void guiClick(int n, int n2, int n3) {
        mc.field_71442_b.func_78753_a(mc.field_71439_g.field_71070_bA.field_75152_c, n, n2, n3, mc.field_71439_g);
    }

    public static float[] invokeFloatArray(String string, Object... objectArray) {
        ScriptEvent event = ScriptEvent.byName(string);
        return event == null ? null : ScriptInvoker.dispatchFloatArray(event, objectArray);
    }

    public static boolean isHidden(String string) {
        return host().isHidden(string);
    }

    public static boolean getButton(String string, String string2) {
        return host().getButton(string, string2);
    }

    public static String getServerDirection(float f) {
        return ScriptUtils.direction(f).name();
    }

    public static void setSpeedForward(double d) {
        ScriptUtils.setSpeed(d);
    }

    /** Post-processing shaders are not part of Slinky; the capture/apply pair is a harmless no-op. */
    public static void applyBlur(int n, float f) {
    }

    public static void renderBlock(int n, int n2, int n3, int n4, boolean bl, boolean bl2) {
        ScriptUtils.blockBox(n, n2, n3, 0.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f, n4, bl, bl2);
    }

    public static void registerButton(String string, boolean bl) {
        ScriptManager.pendingSettings.add(new Object[]{1, string, bl});
    }

    public static String getDirection() {
        return ScriptUtils.direction().name();
    }

    public static void addFriend(String string) {
        host().addFriend(string);
    }

    public static String getScriptName() {
        return ScriptInvoker.currentScriptName();
    }

    public static Entity getKillAuraTarget() {
        return host().target("KillAura");
    }

    public static void enable(String string) {
        if (host().moduleExists(string) && !host().isEnabled(string)) {
            host().setEnabled(string, true);
        }
    }

    public static float[] getRotationsToPos(double d, double d2, double d3) {
        float[] last = ScriptUtils.currentRotation();
        return ScriptUtils.toPositionFixed(d, d2, d3, last[0], last[1]);
    }

    public static void prepareBloom() {
    }

    public static Entity getAimAssistTarget() {
        return host().target("AimAssist");
    }

    public static String getVersion() {
        return host().version();
    }

    public static void setSlider(String string, String string2, double d) {
        host().setSlider(string, string2, d);
    }

    public static boolean isEnemy(String string) {
        return host().isEnemy(string);
    }

    public static boolean canInteract(Block block) {
        return ScriptUtils.isInteractable(block);
    }

    public static String getUser() {
        return host().user();
    }

    public static void removeEnemy(String string) {
        host().removeEnemy(string);
    }

    public static void pling() {
        mc.field_71439_g.func_85030_a("note.pling", 1.0f, 1.0f);
    }

    public static boolean runRavenCommand(String string) {
        return host().runClientCommand(string);
    }

    public static Map<String, Object> getSettings(String string) {
        Map<String, Object> settings = host().getSettings(string);
        return settings == null ? null : new HashMap<String, Object>(settings);
    }

    public static void registerSlider(String string, String string2, int n, String[] stringArray) {
        ScriptManager.pendingSettings.add(new Object[]{3, string, string2, n, stringArray});
    }

    public static void disable(String string) {
        if (host().moduleExists(string) && host().isEnabled(string)) {
            host().setEnabled(string, false);
        }
    }

    public static void prepareBlur() {
    }

    public static Entity getBacktrackTarget() {
        return host().target("Backtrack");
    }

    public static void sendPacketNoEvent(Packet packet) {
        host().sendPacketNoEvent(packet);
    }

    public static int invokeBoolean(String string, Object... objectArray) {
        ScriptEvent event = ScriptEvent.byName(string);
        return event == null ? -1 : ScriptInvoker.dispatchBoolean(event, objectArray);
    }

    public static void removeFriend(String string) {
        host().removeFriend(string);
    }

    public static void registerSlider(String string, String string2, double d, double d2, double d3, double d4) {
        ScriptManager.pendingSettings.add(new Object[]{2, string, string2, d, d2, d3, d4});
    }

    public static boolean isFriend(String string) {
        return host().isFriend(string);
    }

    public static void invoke(String string, Object... objectArray) {
        ScriptEvent event = ScriptEvent.byName(string);
        if (event != null) {
            ScriptInvoker.dispatch(event, objectArray);
        }
    }

    public static void leftClick() {
        host().leftClick();
    }

    public static boolean isFacingDiagonal() {
        return ScriptUtils.diagonalYaw();
    }

    public static void setSpeed(double d) {
        ScriptUtils.strafe(d);
    }

    public static BlockPos getBedAuraPosition() {
        return null;
    }

    public static void sendPacket(Packet packet) {
        host().sendPacket(packet);
    }

    public static List<String> getBookContents() {
        return ScriptUtils.bookPages();
    }

    public static double distanceToGround(Entity entity) {
        return ScriptUtils.heightAboveGround(entity);
    }

    public static boolean isOnEdge(Entity entity) {
        return ScriptUtils.isAirBelow(entity);
    }

    public static void renderItem(ItemStack itemStack, float f, float f2) {
        ScriptUtils.drawItem(itemStack, f, f2);
    }

    public static void sendMessageNoPrefix(Object object) {
        host().printRaw(String.valueOf(object));
    }

    public static boolean isScaffolding() {
        return host().isScaffolding();
    }

    public static void attack(Entity entity) {
        host().attack(entity);
    }

    public static float[] getBedAuraProgress() {
        return new float[]{0.0f, 0.0f};
    }

    public static boolean isConsuming(EntityPlayer entityPlayer) {
        return ScriptUtils.isEating(entityPlayer);
    }

    public static Object[] getSlider(String string, String string2) {
        return host().getSlider(string, string2);
    }

    public static float[] getRotationsToEntity(Entity entity) {
        float[] last = ScriptUtils.currentRotation();
        return ScriptUtils.toEntityFixed(entity, last[0], last[1]);
    }

    public static void rightClick() {
        host().rightClick();
    }

    public static String getScreen() {
        return ScriptUtils.screenName(mc.field_71462_r);
    }

    public static float[] getRotationsToBlock(BlockPos blockPos, EnumFacing enumFacing) {
        float[] last = ScriptUtils.currentRotation();
        return ScriptUtils.toBlockFixed(blockPos, enumFacing, last[0], last[1]);
    }

    public static boolean isEnabled(String string) {
        return host().moduleExists(string) && host().isEnabled(string);
    }

    /** Slinky has no named colour themes; 0 matches OpenB4's answer for an unknown theme. */
    public static int getThemeRGB(String string) {
        return 0;
    }

    public static void registerDescription(String string) {
        ScriptManager.pendingSettings.add(new Object[]{0, string});
    }

    public static boolean isDiagonal() {
        return ScriptUtils.isDiagonal();
    }

    public static String debug(String string) {
        throw new UnsupportedOperationException("client.debug: R555.m2699 target was not recovered");
    }
}
