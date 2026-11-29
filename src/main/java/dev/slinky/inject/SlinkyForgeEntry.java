package dev.slinky.inject;

import dev.slinky.SlinkyMod;
import java.util.Map;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.event.FMLInitializationEvent;
import net.minecraftforge.fml.common.event.FMLPreInitializationEvent;
import net.minecraftforge.fml.common.network.NetworkCheckHandler;
import net.minecraftforge.fml.relauncher.Side;

@Mod(
    modid = "slinkysemantic",
    name = "Slinky Remake",
    version = "0.5.0-settings",
    clientSideOnly = true,
    acceptableRemoteVersions = "*",
    acceptedMinecraftVersions = "[1.8.9]"
)
public final class SlinkyForgeEntry {
    private final SlinkyMod mod = new SlinkyMod();

    @Mod.EventHandler
    public void preInit(FMLPreInitializationEvent event) {
        this.mod.preInitialize();
    }

    @Mod.EventHandler
    public void init(FMLInitializationEvent event) {
        this.mod.initialize();
    }

    /** Accept any remote mod list so integrated singleplayer is not rejected. */
    @NetworkCheckHandler
    public boolean checkModList(Map<String, String> modList, Side side) {
        return true;
    }
}
