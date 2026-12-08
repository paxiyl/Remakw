package dev.slinky.script;

import net.minecraft.client.gui.GuiScreen;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.network.Packet;

import java.util.function.BiConsumer;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.Predicate;

/**
 * Entry points the client calls to feed game events into scripts. Port of OpenB4's ScriptEvents:
 * the Forge subscribers became plain methods that Slinky's hooks call.
 */
public class ScriptEvents {
    static Runnable preUpdate;
    static Function<Object[], Object[]> preMotion;
    static Predicate<Packet> packetSent;
    static Predicate<Packet> packetReceived;
    static Consumer<Entity> worldJoin;
    static BiConsumer<String, EntityPlayer> antiCheatFlag;
    static BiConsumer<String, EntityPlayer> bedWarsAlert;
    static GuiScreen openedScreen;

    public static boolean bind(Class<?> clazz) {
        preUpdate = ScriptInvoker.runnable(clazz, "m7a3f19c8e42bd6");
        preMotion = ScriptInvoker.function(clazz, "mc5810fa29d73e4", Object[].class, Object[].class);
        packetSent = ScriptInvoker.predicate(clazz, "mf2946c1e83ab75", Packet.class);
        packetReceived = ScriptInvoker.predicate(clazz, "m63b8ed2f901ca4", Packet.class);
        worldJoin = ScriptInvoker.consumer(clazz, "m18de7b40ac926f", Entity.class);
        antiCheatFlag = ScriptInvoker.biConsumer(clazz, "ma047d95c3e68bf", String.class, EntityPlayer.class);
        bedWarsAlert = ScriptInvoker.biConsumer(clazz, "m9e2c74a1fd5038", String.class, EntityPlayer.class);
        return preUpdate != null && preMotion != null && packetSent != null && packetReceived != null && worldJoin != null && antiCheatFlag != null && bedWarsAlert != null;
    }

    /** @return false when a script cancelled the mouse event. */
    public static boolean mouse(int button, boolean state, int dwheel, int x, int y) {
        if (button == -1 && dwheel == 0) {
            return true;
        }
        boolean pressed = state;
        if (dwheel > 0) {
            pressed = true;
        }
        return ScriptInvoker.dispatchBoolean(ScriptEvent.MOUSE, button, pressed, x, y) != 0;
    }

    public static void key(int key, boolean state, boolean gui) {
        ScriptInvoker.dispatch(ScriptEvent.KEY, org.lwjgl.input.Keyboard.getKeyName(key), key, state, gui);
    }

    /** @return false when a script cancelled the chat message. */
    public static boolean chat(String formattedText, int type) {
        if (!ScriptUtil.inGame()) {
            return true;
        }
        return ScriptInvoker.dispatchBoolean(ScriptEvent.CHAT, formattedText, (byte) type) != 0;
    }

    public static void antiCheatFlag(String string, EntityPlayer entityPlayer) {
        antiCheatFlag.accept(string, entityPlayer);
    }

    public static void bedWarsAlert(String string, EntityPlayer entityPlayer) {
        bedWarsAlert.accept(string, entityPlayer);
    }

    public static void postMotion() {
        ScriptInvoker.dispatch(ScriptEvent.POST_MOTION);
    }

    public static Float movementYaw(float f) {
        return ScriptInvoker.dispatchFloat(ScriptEvent.GET_MOVEMENT_YAW, f);
    }

    public static boolean ircMessage(String string) {
        return ScriptInvoker.dispatchBoolean(ScriptEvent.IRC_MESSAGE, string) != 0;
    }

    public static float[] rotations(float f, float f2) {
        return ScriptInvoker.dispatchFloatArray(ScriptEvent.GET_ROTATIONS, f, f2);
    }

    public static void preUpdate() {
        preUpdate.run();
        if (openedScreen != null) {
            ScriptInvoker.dispatch(ScriptEvent.GUI_UPDATE, ScriptUtils.screenName(openedScreen), true);
            openedScreen = null;
        }
        ScriptInvoker.dispatch(ScriptEvent.PRE_UPDATE);
    }

    public static void renderTick(float partialTicks) {
        if (!ScriptUtil.inGame()) {
            return;
        }
        ScriptInvoker.dispatch(ScriptEvent.RENDER_TICK, partialTicks);
    }

    public static void renderWorld(float partialTicks) {
        if (!ScriptUtil.inGame()) {
            return;
        }
        ScriptInvoker.dispatch(ScriptEvent.RENDER_WORLD, partialTicks);
    }

    /** @param values x, y, z, yaw, pitch, onGround, sprinting, sneaking (see ScriptApi.PlayerState) */
    public static Object[] preMotion(Object[] values) {
        return preMotion.apply(values);
    }

    /** Scripts may edit the input object; the caller copies the values back into the game's movement input. */
    public static void prePlayerInput(ScriptApi.MovementInput input) {
        ScriptInvoker.dispatch(ScriptEvent.PRE_PLAYER_INPUT, input);
    }

    public static void postPlayerInput() {
        ScriptInvoker.dispatch(ScriptEvent.POST_PLAYER_INPUT);
    }

    public static void join(Entity entity) {
        worldJoin.accept(entity);
    }

    public static boolean packetSent(Packet packet) {
        return packetSent.test(packet);
    }

    public static boolean packetReceived(Packet packet) {
        return packetReceived.test(packet);
    }

    /** A screen is about to open (screen != null) or the current one is closing (screen == null). */
    public static void guiOpen(GuiScreen screen) {
        if (screen != null) {
            openedScreen = screen;
        } else if (Defaults.mc.field_71462_r != null) {
            openedScreen = null;
            ScriptInvoker.dispatch(ScriptEvent.GUI_UPDATE, ScriptUtils.screenName(Defaults.mc.field_71462_r), false);
        }
    }

    public static void locraw(String string) {
        ScriptInvoker.dispatch(ScriptEvent.LOCRAW, string);
    }
}
