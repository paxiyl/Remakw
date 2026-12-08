package dev.slinky.script;

import net.minecraft.client.entity.EntityPlayerSP;
import net.minecraft.client.gui.GuiScreen;
import net.minecraft.entity.Entity;
import net.minecraft.network.Packet;
import net.minecraft.network.play.server.S02PacketChat;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.MathHelper;
import net.minecraft.world.World;
import org.lwjgl.input.Keyboard;
import org.lwjgl.input.Mouse;

/**
 * Static entry points that Slinky's game hooks call to drive scripts. Everything is a cheap no-op
 * while no script is enabled (ScriptManager.events == null).
 */
public final class ScriptHooks implements Defaults {
    /** Packet that scripts must not see (set while ScriptApi sends a packet "without events"). */
    private static Packet skipPacket;

    private static boolean inMotion;
    private static double savedX;
    private static double savedZ;
    private static float savedYaw;
    private static float savedPitch;
    private static boolean savedGround;
    private static boolean savedSprint;
    private static boolean savedSneak;
    private static AxisAlignedBB savedBox;

    private static long tickCounter;
    private static long requestTick = -1000L; // NOT Long.MIN_VALUE: tickCounter - MIN_VALUE overflows negative and reads as "request is fresh"
    private static float requestYaw;
    private static float requestPitch;
    private static long scriptRotationTick = -1000L; // same overflow trap as requestTick
    private static boolean movementFix = true;
    private static float[] tickRotations;
    private static long tickRotationsTick = Long.MIN_VALUE;
    private static float sentYaw;
    private static long sentTick = Long.MIN_VALUE;
    private static boolean placeSwapped;
    private static float placeSavedYaw, placeSavedPitch, placeSavedPrevYaw, placeSavedPrevPitch;

    private static boolean swappedYaw;
    private static java.lang.reflect.Field lastYawField;
    private static java.lang.reflect.Field lastPitchField;
    private static float movementSavedYaw;

    private ScriptHooks() {
    }

    private static boolean active() {
        return ScriptManager.events != null && ScriptUtil.inGame();
    }

    // ---- ticks ----------------------------------------------------------------------------
    public static void tickStart() {
        ++tickCounter;
    }

    /**
     * Head of EntityPlayerSP.onUpdate, exactly where OpenB4 fires onPreUpdate: after the game has
     * read the keyboard for this tick and before movement input is applied, so scripts that set
     * keybinds, jump, strafe or rotation here take effect on the same tick.
     */
    public static void playerUpdate(EntityPlayerSP player) {
        if (player == mc.field_71439_g && active()) {
            ScriptEvents.preUpdate();
        }
    }

    public static void renderTickEnd() {
        if (ScriptManager.events != null) {
            ScriptEvents.renderTick(dev.slinky.client.MinecraftFields.timer(mc).field_74281_c);
        }
    }

    public static void renderWorld(float partialTicks) {
        if (ScriptManager.events != null) {
            ScriptEvents.renderWorld(partialTicks);
        }
    }

    // ---- input ----------------------------------------------------------------------------
    public static void keyEvent(boolean gui) {
        if (ScriptManager.events != null) {
            ScriptEvents.key(Keyboard.getEventKey(), Keyboard.getEventKeyState(), gui);
        }
    }

    /** @return false when a script cancelled the current mouse event. */
    public static boolean mouseEvent() {
        if (ScriptManager.events == null) {
            return true;
        }
        return ScriptEvents.mouse(Mouse.getEventButton(), Mouse.getEventButtonState(), Mouse.getEventDWheel(), Mouse.getEventX(), Mouse.getEventY());
    }

    // ---- world / gui / chat ---------------------------------------------------------------
    public static void guiOpen(GuiScreen screen) {
        if (ScriptManager.events != null) {
            ScriptEvents.guiOpen(screen);
        }
    }

    public static void entityJoin(World world, Entity entity) {
        if (ScriptManager.events != null && world != null && world.field_72995_K) {
            ScriptEvents.join(entity);
        }
    }

    /** @return true when a script cancelled the chat packet. Runs on the game thread only. */
    public static boolean chatReceived(S02PacketChat packet) {
        if (ScriptManager.events == null || !mc.func_152345_ab() || packet == null || packet.func_148915_c() == null) {
            return false;
        }
        return !ScriptEvents.chat(packet.func_148915_c().func_150254_d(), packet.func_179841_c());
    }

    // ---- packets --------------------------------------------------------------------------
    /** @return false when a script cancelled the outgoing packet. */
    public static boolean packetSending(Packet packet) {
        if (ScriptManager.events == null || packet == skipPacket) {
            return true;
        }
        return ScriptEvents.packetSent(packet);
    }

    /** @return false when a script cancelled the incoming packet. */
    public static boolean packetReceiving(Packet packet) {
        if (ScriptManager.events == null) {
            return true;
        }
        return ScriptEvents.packetReceived(packet);
    }

    public static void sendPacket(Packet packet) {
        if (mc.func_147114_u() != null) {
            mc.func_147114_u().func_147297_a(packet);
        }
    }

    public static void sendPacketNoScripts(Packet packet) {
        skipPacket = packet;
        try {
            sendPacket(packet);
        } finally {
            skipPacket = null;
        }
    }

    // ---- motion ---------------------------------------------------------------------------
    /** Head of EntityPlayerSP.onUpdateWalkingPlayer: lets scripts rewrite what the server is told. */
    public static void preMotion(EntityPlayerSP player) {
        if (inMotion) {
            restoreMotion(player);
        }
        if (!active() || player != mc.field_71439_g) {
            return;
        }
        AxisAlignedBB box = player.func_174813_aQ();
        float yaw = player.field_70177_z;
        float pitch = player.field_70125_A;
        float[] requested = rotationsForTick(yaw, pitch);
        if (requested != null && requested.length >= 2) {
            yaw = requested[0];
            pitch = requested[1];
            scriptRotationTick = tickCounter;
        }
        if (tickCounter - requestTick <= 1L) {
            yaw = requestYaw;
            pitch = requestPitch;
        }
        pitch = MathHelper.func_76131_a(pitch, -90.0f, 90.0f);
        sentYaw = yaw;
        sentTick = tickCounter;
        Object[] values = new Object[]{player.field_70165_t, box.field_72338_b, player.field_70161_v, yaw, pitch, player.field_70122_E, player.func_70051_ag(), player.func_70093_af()};
        Object[] result;
        try {
            result = ScriptEvents.preMotion(values);
        } catch (RuntimeException failure) {
            result = values;
        }
        if (result == null || result.length < 8) {
            result = values;
        }
        savedX = player.field_70165_t;
        savedZ = player.field_70161_v;
        savedYaw = player.field_70177_z;
        savedPitch = player.field_70125_A;
        savedGround = player.field_70122_E;
        savedSprint = player.func_70051_ag();
        savedSneak = player.func_70093_af();
        savedBox = box;
        inMotion = true;
        player.field_70165_t = (Double) result[0];
        double dy = (Double) result[1] - box.field_72338_b;
        if (dy != 0.0) {
            player.func_174826_a(box.func_72317_d(0.0, dy, 0.0));
        }
        player.field_70161_v = (Double) result[2];
        player.field_70177_z = (Float) result[3];
        player.field_70125_A = (Float) result[4];
        sentYaw = (Float) result[3];
        player.field_70122_E = (Boolean) result[5];
        if (player.func_70051_ag() != (Boolean) result[6]) {
            player.func_70031_b((Boolean) result[6]);
        }
        if (player.func_70093_af() != (Boolean) result[7]) {
            player.func_70095_a((Boolean) result[7]);
        }
    }

    /** Every return of EntityPlayerSP.onUpdateWalkingPlayer. */
    public static void postMotion(EntityPlayerSP player) {
        if (inMotion) {
            restoreMotion(player);
            if (ScriptManager.events != null) {
                ScriptEvents.postMotion();
            }
        }
    }

    private static void restoreMotion(EntityPlayerSP player) {
        inMotion = false;
        player.field_70165_t = savedX;
        player.field_70161_v = savedZ;
        player.field_70177_z = savedYaw;
        player.field_70125_A = savedPitch;
        player.field_70122_E = savedGround;
        if (savedBox != null) {
            player.func_174826_a(savedBox);
            savedBox = null;
        }
        if (player.func_70051_ag() != savedSprint) {
            player.func_70031_b(savedSprint);
        }
        if (player.func_70093_af() != savedSneak) {
            player.func_70095_a(savedSneak);
        }
    }

    /** Rotation the server last saw from the player: [yaw, pitch], or null if it cannot be read. */
    public static float[] lastRotations() {
        EntityPlayerSP player = mc.field_71439_g;
        if (player == null) {
            return null;
        }
        try {
            if (lastYawField == null) {
                lastYawField = dev.slinky.inject.ReflectionHelper.findField(EntityPlayerSP.class, "lastReportedYaw", "field_175164_bL");
                lastPitchField = dev.slinky.inject.ReflectionHelper.findField(EntityPlayerSP.class, "lastReportedPitch", "field_175165_bM");
            }
            return new float[]{lastYawField.getFloat(player), lastPitchField.getFloat(player)};
        } catch (Throwable failure) {
            return null;
        }
    }

    /** client.setRotations: the server sees this rotation for the next motion packets (the camera is untouched). */
    public static void requestRotations(float yaw, float pitch) {
        requestYaw = yaw;
        requestPitch = MathHelper.func_76131_a(pitch, -90.0f, 90.0f);
        requestTick = tickCounter;
    }

    public static boolean rotationActive() {
        return tickCounter - requestTick <= 1L || tickCounter - scriptRotationTick <= 1L;
    }

    /** Movement is always relative to the real camera yaw here, so "movement fix" only records the script's wish. */
    public static void setMovementFix(boolean enabled) {
        movementFix = enabled;
    }

    public static boolean movementFixActive() {
        return movementFix;
    }

    /** Tail of MovementInputFromOptions.updatePlayerMoveState: scripts may edit forward/strafe/jump/sneak. */
    public static void prePlayerInput() {
        if (!active() || mc.field_71439_g == null || mc.field_71439_g.field_71158_b == null) {
            return;
        }
        rotationsForTick(mc.field_71439_g.field_70177_z, mc.field_71439_g.field_70125_A);
        ScriptApi.MovementInput wrapper = new ScriptApi.MovementInput();
        wrapper.forward = mc.field_71439_g.field_71158_b.field_78900_b;
        wrapper.strafe = mc.field_71439_g.field_71158_b.field_78902_a;
        wrapper.jump = mc.field_71439_g.field_71158_b.field_78901_c;
        wrapper.sneak = mc.field_71439_g.field_71158_b.field_78899_d;
        ScriptEvents.prePlayerInput(wrapper);
        mc.field_71439_g.field_71158_b.field_78900_b = wrapper.forward;
        mc.field_71439_g.field_71158_b.field_78902_a = wrapper.strafe;
        mc.field_71439_g.field_71158_b.field_78901_c = wrapper.jump;
        mc.field_71439_g.field_71158_b.field_78899_d = wrapper.sneak;
    }

    public static void postPlayerInput() {
        if (active()) {
            ScriptEvents.postPlayerInput();
        }
    }

    // ---- movement yaw ---------------------------------------------------------------------
    /** Yaw the player's movement is relative to right now (script override or the real yaw). */
    private static float[] rotationsForTick(float yaw, float pitch) {
        if (tickRotationsTick != tickCounter) {
            tickRotations = ScriptEvents.rotations(yaw, pitch);
            tickRotationsTick = tickCounter;
        }
        return tickRotations;
    }

    /** Rotation that this tick's flying packet will carry (script rotation or request), or null if none. */
    private static float[] plannedRotation(EntityPlayerSP player) {
        float[] r = rotationsForTick(player.field_70177_z, player.field_70125_A);
        float[] out = null;
        if (r != null && r.length >= 2) {
            out = new float[]{r[0], r[1]};
        }
        if (tickCounter - requestTick <= 1L) {
            out = new float[]{requestYaw, requestPitch};
        }
        return out;
    }

    /** Yaw the server will be told this tick, if a script rotation is active (else the real yaw). */
    private static float baseMovementYaw() {
        float yaw = mc.field_71439_g == null ? 0.0f : mc.field_71439_g.field_70177_z;
        if (movementFix && active() && mc.field_71439_g != null) {
            float[] planned = plannedRotation(mc.field_71439_g);
            if (planned != null) {
                return planned[0];
            }
        }
        return yaw;
    }

    public static float movementYaw() {
        float yaw = baseMovementYaw();
        if (ScriptManager.events != null && mc.field_71439_g != null) {
            Float override = ScriptEvents.movementYaw(yaw);
            if (override != null) {
                return override;
            }
        }
        return yaw;
    }

    public static void beforeMoveFlying(Entity entity) {
        swappedYaw = false;
        if (ScriptManager.events == null || entity != mc.field_71439_g) {
            return;
        }
        float base = baseMovementYaw();
        Float override = ScriptEvents.movementYaw(base);
        float target = override != null ? override : base;
        if (target != entity.field_70177_z) {
            movementSavedYaw = entity.field_70177_z;
            entity.field_70177_z = target;
            swappedYaw = true;
        }
    }

    public static void afterMoveFlying(Entity entity) {
        if (swappedYaw) {
            entity.field_70177_z = movementSavedYaw;
            swappedYaw = false;
        }
    }

    // ---- block placement ------------------------------------------------------------------
    /** Before rightClickMouse: re-aim the ray at the rotation this tick's flying packet will carry. */
    public static void beginPlace() {
        EntityPlayerSP player = mc.field_71439_g;
        placeSwapped = false;
        if (!active() || player == null) {
            return;
        }
        float[] last = plannedRotation(player);
        if (last == null) {
            return;
        }
        last[1] = MathHelper.func_76131_a(last[1], -90.0f, 90.0f);
        placeSavedYaw = player.field_70177_z;
        placeSavedPitch = player.field_70125_A;
        placeSavedPrevYaw = player.field_70126_B;
        placeSavedPrevPitch = player.field_70127_C;
        player.field_70177_z = player.field_70126_B = last[0];
        player.field_70125_A = player.field_70127_C = last[1];
        placeSwapped = true;
        mc.field_71460_t.func_78473_a(1.0f);
    }

    public static void endPlace() {
        EntityPlayerSP player = mc.field_71439_g;
        if (placeSwapped && player != null) {
            player.field_70177_z = placeSavedYaw;
            player.field_70125_A = placeSavedPitch;
            player.field_70126_B = placeSavedPrevYaw;
            player.field_70127_C = placeSavedPrevPitch;
        }
        placeSwapped = false;
    }
}
