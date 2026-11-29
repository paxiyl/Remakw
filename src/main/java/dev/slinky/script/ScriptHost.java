package dev.slinky.script;

import java.io.File;
import java.util.List;
import java.util.Map;
import net.minecraft.entity.Entity;
import net.minecraft.network.Packet;

/**
 * Everything the script engine needs from the surrounding client. Slinky implements this once
 * (SlinkyScriptHost); the engine itself never touches Slinky classes directly.
 */
public interface ScriptHost {
    /** Opens a resource packed inside the client (null when absent). */
    java.io.InputStream openResource(String path);

    /** Folder holding the *.java scripts. */
    File scriptsDirectory();

    /** Classpath handed to the script compiler, or null to use the JVM default. */
    String compileClasspath();

    /** Parent class loader for compiled scripts (must see ScriptApi). */
    ClassLoader parentClassLoader();

    /** True when a script with this name would clash with a built-in module. */
    boolean conflictsWithBuiltIn(String name);

    /** Creates (but does not register) the module for a script. */
    ScriptHandle createModule(Script script);

    /** Registers a freshly loaded script module and its settings (see ScriptManager.pendingSettings). */
    void registerModule(Script script, ScriptHandle module, List<Object[]> settings);

    /** Disables and removes the module of a script. */
    void removeModule(Script script, ScriptHandle module);

    /** Disables a script module without removing it. */
    void disableModule(ScriptHandle module);

    /** Prints a chat line to the player; '&' colour codes are allowed. */
    void print(String message);

    /** Prints a line without the client prefix. */
    void printRaw(String message);

    /** Prints a line whose click suggests the given text in the chat box (used for hidden error logs). */
    void printSuggest(String message, String hover, String suggestion);

    // ----- modules.* -----
    boolean moduleExists(String name);
    boolean isEnabled(String name);
    void setEnabled(String name, boolean enabled);
    boolean isHidden(String name);
    Map<String, Object> getSettings(String module);
    boolean getButton(String module, String setting);
    void setButton(String module, String setting, boolean value);
    Object[] getSlider(String module, String setting);
    void setSlider(String module, String setting, double value);
    Map<String, List<String>> categories();
    Entity target(String module);

    int getColor(String module, String setting);
    void showGui();

    // ----- client.* -----
    boolean isFriend(String name);
    void addFriend(String name);
    void removeFriend(String name);
    boolean isEnemy(String name);
    void addEnemy(String name);
    void removeEnemy(String name);
    String user();
    String version();
    String uid();
    boolean runClientCommand(String command);
    void sendPacket(Packet packet);
    void sendPacketNoEvent(Packet packet);
    void setTimer(float speed);
    void leftClick();
    void rightClick();
    void attack(Entity entity);
    /** Last rotation the server saw, [yaw, pitch]. */
    float[] lastRotations();
    /** Yaw the player's movement is currently relative to. */
    float movementYaw();
    boolean isScaffolding();
    boolean isTowering();
}
