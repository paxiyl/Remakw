package dev.slinky.script;

import dev.slinky.module.RecoveredUiLayout;
import dev.slinky.setting.ActionSetting;
import java.awt.Desktop;
import java.io.File;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.Locale;

/** The single "Manager" card on the Scripts tab: load scripts, open the folder, read the documentation. */
public final class ScriptManagerModule extends ScriptCardModule {
    private long lastLoad;
    private final long cooldown = 1000L;

    public ScriptManagerModule() {
        super("scriptmanager", ScriptManager.MANAGER_NAME, "Load and manage scripts");
        ActionSetting load = this.add(new ActionSetting("loadScripts", "Load scripts", this::loadScripts));
        ActionSetting folder = this.add(new ActionSetting("openFolder", "Open folder", this::openFolder));
        ActionSetting docs = this.add(new ActionSetting("viewDocs", "View documentation", this::viewDocs));
        this.controls.add(new RecoveredUiLayout.Control(null, load));
        this.controls.add(new RecoveredUiLayout.Control(null, folder));
        this.controls.add(new RecoveredUiLayout.Control(null, docs));
    }

    @Override
    public int descriptorFlags() {
        return 3;
    }

    private static String seconds(double value) {
        String text = String.format(Locale.ROOT, "%.1f", value);
        return text.endsWith(".0") ? text.substring(0, text.length() - 2) : text;
    }

    public void loadScripts() {
        if (ScriptManager.compiler() == null) {
            ScriptChat.print(ScriptManager.compilerProblem());
        } else if (ScriptManager.loading) {
            ScriptChat.print("&cScripts are still loading...");
        } else {
            long now = System.currentTimeMillis();
            long since = Math.abs(now - this.lastLoad);
            if (since < this.cooldown) {
                ScriptChat.print("&cYou are on cooldown for " + seconds((double) (this.cooldown - since) / 1000.0) + "s.");
            } else {
                this.lastLoad = now;
                ScriptManager.reload();
                if (ScriptManager.scripts.isEmpty()) {
                    ScriptChat.print("&7No scripts found in &b" + ScriptManager.host().scriptsDirectory().getPath() + "&7.");
                } else {
                    int count = ScriptManager.loadedCount;
                    long took = Math.abs(System.currentTimeMillis() - this.lastLoad);
                    String time = took < 100L ? "&b" + took + "&7ms" : "&b" + seconds((double) took / 1000.0) + "&7s";
                    ScriptChat.print("&7Loaded &b" + count + " &7script" + (count == 1 ? "" : "s") + " in " + time + ".");
                }
            }
        }
    }

    public void openFolder() {
        File dir = ScriptManager.host().scriptsDirectory();
        dir.mkdirs();
        try {
            Desktop.getDesktop().open(dir);
        } catch (Throwable failure) {
            ScriptChat.print("&7Scripts folder: &b" + dir.getAbsolutePath());
        }
    }

    public void viewDocs() {
        File target = new File(ScriptManager.host().scriptsDirectory().getAbsoluteFile().getParentFile(), "SCRIPTING_API.md");
        try (InputStream in = dev.slinky.inject.Platform.resource("/assets/slinkysemantic/SCRIPTING_API.md")) {
            if (in == null) {
                ScriptChat.print("&cError retrieving API docs!");
                return;
            }
            Files.copy(in, target.toPath(), StandardCopyOption.REPLACE_EXISTING);
        } catch (Throwable failure) {
            ScriptChat.print("&cError retrieving API docs!");
            return;
        }
        try {
            Desktop.getDesktop().open(target);
        } catch (Throwable failure) {
            ScriptChat.print("&7API docs saved to &b" + target.getAbsolutePath());
        }
    }
}
