package dev.slinky.script;

import dev.slinky.module.ModuleManager;
import dev.slinky.inject.Platform;

/** Installs the script engine into the client (called once from SlinkyMod). */
public final class ScriptSystem {
    private static boolean firstTick = true;

    private ScriptSystem() {
    }

    public static void install(ModuleManager manager) {
        ScriptManager.setHost(new SlinkyScriptHost(manager));
        if (!ScriptEvents.bind(ScriptDelegated.class)) {
            Platform.log("Script event binding failed; scripts will not receive game events");
        }
        manager.registerScript(new ScriptManagerModule());
        manager.registerScript(new dev.slinky.module.impl.ScaffoldModule(manager));
        manager.registerScript(new dev.slinky.module.impl.PlaceAssistModule(manager));
        manager.registerScript(new dev.slinky.module.impl.GodPlaceModule(manager));
        manager.registerScript(new dev.slinky.module.impl.AutoStyleModule());
        manager.registerScript(new dev.slinky.module.impl.SpeedTellyModule(manager));
    }

    /** Start of every client tick: drives scripts and performs the first automatic load. */
    public static void tickStart() {
        if (firstTick && ScriptUtil.inGame()) {
            firstTick = false;
            try {
                ScriptManager.reload();
            } catch (Throwable failure) {
                Platform.log("Script load failed", failure);
            }
        }
        try {
            ScriptHooks.tickStart();
        } catch (Throwable failure) {
            Platform.log("Script tick failed", failure);
        }
    }

    /** End of every rendered frame (RenderTickEvent END). */
    public static void renderTickEnd() {
        try {
            ScriptHooks.renderTickEnd();
        } catch (Throwable failure) {
            Platform.log("Script render tick failed", failure);
        }
    }
}
