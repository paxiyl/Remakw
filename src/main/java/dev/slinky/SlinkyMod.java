package dev.slinky;

import dev.slinky.client.ClientEventBridge;
import dev.slinky.client.SlinkyCommand;
import dev.slinky.client.hook.GameHooks;
import dev.slinky.client.render.GuiAppearance;
import dev.slinky.client.render.ProfileServices;
import dev.slinky.config.ConfigStore;
import dev.slinky.config.InitialSettings;
import dev.slinky.inject.ReloadState;
import dev.slinky.module.CoreModules;
import dev.slinky.module.ModuleManager;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.attribute.FileAttribute;
import net.minecraft.client.Minecraft;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

public final class SlinkyMod {
    public static final String MOD_ID = "slinkysemantic";
    public static final String NAME = "Slinky Remake";
    public static final String VERSION = "0.5.0-settings";
    private ModuleManager modules;
    private ConfigStore config;
    private final Logger logger = LogManager.getLogger((String)"Slinky Remake");

    public void preInitialize() {
        this.modules = new ModuleManager();
        CoreModules.register(this.modules);
        GuiAppearance.configureMissing(this.modules.find("GUI"));
        InitialSettings.applyMissing(this.modules);
        GameHooks.install(this.modules);
        Path base = SlinkyMod.slinkyDirectory();
        Path configPath = base.resolve("slinky-semantic.json");
        try {
            Files.createDirectories(base, new FileAttribute[0]);
        }
        catch (IOException var5) {
            this.logger.error("Could not create the configuration directory", (Throwable)var5);
        }
        this.config = new ConfigStore(configPath);
        this.modules.input().profiles(this.config, new ProfileServices.FilesHost(this.modules, base.resolve("profiles"), this.config));
        this.modules.setPersistence(new Runnable(){

            @Override
            public void run() {
                SlinkyMod.this.saveConfiguration();
            }
        });
        try {
            this.config.load(this.modules);
        }
        catch (IOException var4) {
            this.logger.error("Could not load Slinky configuration", (Throwable)var4);
        }
        this.modules.enableAlwaysOn();
    }

    public void initialize() {
        dev.slinky.script.ScriptSystem.install(this.modules);
        GuiAppearance.configureMissing(this.modules.find("GUI"));
        ClientEventBridge.install(new ClientEventBridge(this.modules, 54, new SlinkyCommand(this.modules)));
        this.modules.persist();
        Thread hook = new Thread(new Runnable(){

            @Override
            public void run() {
                SlinkyMod.this.modules.persistOnExit();
            }
        }, "slinky-config-save");
        ReloadState.replaceHook(hook);
    }

    public ModuleManager modules() {
        return this.modules;
    }

    public static Path slinkyDirectory() {
        String home = System.getProperty("user.home");
        return home != null && !home.isEmpty() ? Paths.get(home, new String[0]).resolve(".slinky") : Minecraft.func_71410_x().field_71412_D.toPath().resolve("config");
    }

    private void saveConfiguration() {
        try {
            this.config.save(this.modules);
        }
        catch (IOException var2) {
            this.logger.error("Could not save Slinky configuration", (Throwable)var2);
        }
    }
}

