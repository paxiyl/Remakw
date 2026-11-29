package dev.slinky.inject;

import java.util.Map;
import net.minecraftforge.fml.relauncher.IFMLLoadingPlugin;

@IFMLLoadingPlugin.MCVersion(value="1.8.9")
@IFMLLoadingPlugin.SortingIndex(value=1001)
public final class SlinkyLoadingPlugin
implements IFMLLoadingPlugin {
    static boolean runtimeDeobfuscation;

    public String[] getASMTransformerClass() {
        return new String[]{"dev.slinky.inject.SlinkyTransformer"};
    }

    public String getModContainerClass() {
        return null;
    }

    public String getSetupClass() {
        return null;
    }

    public void injectData(Map<String, Object> data) {
        Object flag = data.get("runtimeDeobfuscationEnabled");
        runtimeDeobfuscation = flag instanceof Boolean && (Boolean)flag != false;
    }

    public String getAccessTransformerClass() {
        return null;
    }
}

