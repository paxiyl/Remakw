package dev.slinky.client;

import dev.slinky.client.ForgeInputAdapter;
import dev.slinky.client.GuiMenuCommand;
import dev.slinky.client.GuiModuleList;
import dev.slinky.client.GuiModuleSettings;
import dev.slinky.client.hook.GameHooks;
import dev.slinky.client.packet.PacketPipeline;
import dev.slinky.client.render.RecoveredGuiScreen;
import dev.slinky.inject.ReflectionHelper;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.impl.AutoBlockModule;
import dev.slinky.setting.Setting;
import io.netty.channel.Channel;
import io.netty.channel.ChannelHandler;
import java.io.IOException;
import java.lang.reflect.Field;
import java.util.Arrays;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiScreen;
import net.minecraft.client.network.NetHandlerPlayClient;
import net.minecraft.command.CommandBase;
import net.minecraft.command.CommandException;
import net.minecraft.command.ICommandSender;
import net.minecraft.network.NetworkManager;
import net.minecraft.util.ChatComponentText;
import net.minecraft.util.ChatComponentTranslation;
import net.minecraft.util.EnumChatFormatting;
import net.minecraft.util.IChatComponent;
import org.lwjgl.input.Keyboard;
import org.lwjgl.input.Mouse;

public final class ClientEventBridge {
    private static ClientEventBridge instance;
    private final ModuleManager modules;
    private final int openGuiKeyCode;
    private final CommandBase command;
    private boolean keyPending;
    private boolean mousePending;
    private Channel attachedChannel;
    private static Field channelField;

    public ClientEventBridge(ModuleManager modules, int openGuiKeyCode, CommandBase command) {
        this.modules = modules;
        this.openGuiKeyCode = openGuiKeyCode;
        this.command = command;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    public static void install(ClientEventBridge bridge) {
        Class<ClientEventBridge> clazz = ClientEventBridge.class;
        synchronized (ClientEventBridge.class) {
            ClientEventBridge previous = instance;
            instance = bridge;
            if (previous != null && previous != bridge) {
                Channel channel = previous.attachedChannel;
                previous.attachedChannel = null;
                previous.keyPending = false;
                previous.mousePending = false;
                if (channel != null && channel.pipeline().get("slinky_semantic_packets") != null) {
                    channel.pipeline().remove("slinky_semantic_packets");
                }
            }
            // ** MonitorExit[var1_1] (shouldn't be in output)
            return;
        }
    }

    public static void clientTick(boolean start) {
        ClientEventBridge bridge = instance;
        if (bridge != null) {
            if (start) {
                bridge.attachPipeline();
            }
            bridge.modules.clientTick(start);
        }
    }

    public static void renderTick(boolean start) {
        ClientEventBridge bridge = instance;
        if (bridge != null) {
            bridge.modules.renderTick(start);
            if (!start) {
                GameHooks.afterFrameRender();
            }
        }
    }

    public static boolean keyboardNext() {
        ClientEventBridge bridge = instance;
        if (bridge != null && bridge.keyPending) {
            bridge.keyPending = false;
            bridge.onKeyInput();
        }
        boolean next = Keyboard.next();
        if (bridge != null) {
            bridge.keyPending = next;
        }
        return next;
    }

    public static boolean mouseNext() {
        ClientEventBridge bridge = instance;
        if (bridge != null && bridge.mousePending) {
            bridge.mousePending = false;
            ForgeInputAdapter.mouse(bridge.modules);
        }
        boolean next = Mouse.next();
        while (next && bridge != null && bridge.swallowMouseEvent()) {
            next = Mouse.next();
        }
        if (bridge != null) {
            bridge.mousePending = next;
        }
        return next;
    }

    private boolean swallowMouseEvent() {
        Module module = this.modules.find("autoblock");
        if (module instanceof AutoBlockModule && ((AutoBlockModule)module).swallowMouseEvent(this.modules.context())) {
            return true;
        }
        return Minecraft.func_71410_x().field_71462_r == null && !dev.slinky.script.ScriptHooks.mouseEvent();
    }

    private void onKeyInput() {
        ForgeInputAdapter.keyboard(this.modules);
        dev.slinky.script.ScriptHooks.keyEvent(false);
        if (Keyboard.getEventKey() == this.openGuiKeyCode && Keyboard.getEventKeyState() && this.needsConfiguration()) {
            Minecraft.func_71410_x().func_147108_a((GuiScreen)new GuiModuleList(this.modules));
        }
    }

    private boolean needsConfiguration() {
        Module gui = this.modules.find("GUI");
        if (gui == null) {
            return true;
        }
        for (Setting<?> setting : gui.getSettings()) {
            if (setting.isConfigured()) continue;
            return true;
        }
        return false;
    }

    public static void handleKeyboardInput(GuiScreen screen) throws IOException {
        ClientEventBridge bridge = instance;
        if (bridge == null || !bridge.screenKeyInput(screen)) {
            screen.func_146282_l();
        }
        dev.slinky.script.ScriptHooks.keyEvent(true);
    }

    public static void handleMouseInput(GuiScreen screen) throws IOException {
        ClientEventBridge bridge = instance;
        if (!dev.slinky.script.ScriptHooks.mouseEvent()) {
            return;
        }
        if (bridge == null || !bridge.screenMouseInput(screen)) {
            screen.func_146274_d();
        }
    }

    private boolean screenKeyInput(GuiScreen screen) {
        if (GuiMenuCommand.handle(screen, Keyboard.getEventKey(), Keyboard.getEventKeyState(), this.modules)) {
            return true;
        }
        return ClientEventBridge.isConfigurationScreen(screen) ? false : (ForgeInputAdapter.keyboard(this.modules) & 0xFF) != 0;
    }

    private boolean screenMouseInput(GuiScreen screen) {
        return ClientEventBridge.isConfigurationScreen(screen) ? false : (ForgeInputAdapter.mouse(this.modules) & 0xFF) != 0;
    }

    private static boolean isConfigurationScreen(GuiScreen screen) {
        return screen instanceof RecoveredGuiScreen || screen instanceof GuiModuleList || screen instanceof GuiModuleSettings;
    }

    public static void loadWorld(Minecraft minecraft) {
        ClientEventBridge bridge = instance;
        if (bridge != null && minecraft.field_71441_e != null) {
            bridge.modules.worldUnload();
        }
    }

    public static void disconnect() {
        final ClientEventBridge bridge = instance;
        if (bridge != null) {
            bridge.attachedChannel = null;
            Minecraft.func_71410_x().func_152344_a(new Runnable(){

                @Override
                public void run() {
                    bridge.modules.worldUnload();
                }
            });
        }
    }

    private void attachPipeline() {
        Channel channel;
        NetHandlerPlayClient handler = Minecraft.func_71410_x().func_147114_u();
        Channel channel2 = channel = handler == null ? null : ClientEventBridge.channel(handler.func_147298_b());
        if (channel != null && channel != this.attachedChannel && channel.isOpen()) {
            this.attachedChannel = channel;
            channel.eventLoop().execute(new Runnable(){

                /*
                 * WARNING - Removed try catching itself - possible behaviour change.
                 */
                @Override
                public void run() {
                    Class<ClientEventBridge> clazz = ClientEventBridge.class;
                    synchronized (ClientEventBridge.class) {
                        try {
                            Field active = ClientEventBridge.class.getDeclaredField("instance");
                            active.setAccessible(true);
                            if (active.get(null) == ClientEventBridge.this && channel.isOpen() && channel.pipeline().get("slinky_semantic_packets") == null && channel.pipeline().get("packet_handler") != null) {
                                channel.pipeline().addBefore("packet_handler", "slinky_semantic_packets", (ChannelHandler)new PacketPipeline(ClientEventBridge.this.modules));
                            }
                        }
                        catch (ReflectiveOperationException failure) {
                            throw new IllegalStateException("Could not check the active Slinky session", failure);
                        }
                        return;
                    }
                }
            });
        }
    }

    private static Channel channel(NetworkManager manager) {
        if (channelField == null) {
            channelField = ReflectionHelper.findField(NetworkManager.class, "channel", "field_150746_k");
        }
        try {
            return (Channel)channelField.get(manager);
        }
        catch (IllegalAccessException var2) {
            throw new IllegalStateException(var2);
        }
    }

    public static boolean sendChatMessage(String message) {
        ClientEventBridge bridge = instance;
        if (bridge != null && message != null && message.startsWith("/")) {
            String[] words = message.substring(1).trim().split(" ");
            String name = words[0];
            if (name.equalsIgnoreCase(bridge.command.func_71517_b()) || bridge.command.func_71514_a() != null && bridge.command.func_71514_a().contains(name)) {
                Minecraft minecraft = Minecraft.func_71410_x();
                try {
                    bridge.command.func_71515_b((ICommandSender)minecraft.field_71439_g, Arrays.copyOfRange(words, 1, words.length));
                }
                catch (CommandException var7) {
                    ChatComponentTranslation error = new ChatComponentTranslation(var7.getMessage(), var7.func_74844_a());
                    error.func_150256_b().func_150238_a(EnumChatFormatting.RED);
                    minecraft.field_71439_g.func_145747_a((IChatComponent)error);
                }
                catch (Throwable var8) {
                    ChatComponentText errorx = new ChatComponentText("Slinky command failed: " + var8);
                    errorx.func_150256_b().func_150238_a(EnumChatFormatting.RED);
                    minecraft.field_71439_g.func_145747_a((IChatComponent)errorx);
                }
                return true;
            }
            return false;
        }
        return false;
    }
}

