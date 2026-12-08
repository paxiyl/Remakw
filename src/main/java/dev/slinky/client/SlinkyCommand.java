package dev.slinky.client;

import dev.slinky.SlinkyMod;
import dev.slinky.config.ConfigStore;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.impl.FriendsModule;
import dev.slinky.setting.Setting;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import net.minecraft.client.gui.GuiScreen;
import net.minecraft.command.CommandBase;
import net.minecraft.command.ICommandSender;
import net.minecraft.util.BlockPos;
import net.minecraft.util.ChatComponentText;
import net.minecraft.util.IChatComponent;

public final class SlinkyCommand
extends CommandBase {
    private final ModuleManager modules;

    public SlinkyCommand(ModuleManager modules) {
        this.modules = modules;
    }

    public String func_71517_b() {
        return "slinky";
    }

    public String func_71518_a(ICommandSender sender) {
        return "/slinky <list|toggle|settings|set|save|import|hitselect>";
    }

    public int func_82362_a() {
        return 0;
    }

    /*
     * Enabled force condition propagation
     * Lifted jumps to return sites
     */
    public void func_71515_b(ICommandSender sender, String[] args) {
        try {
            if (args.length != 0 && !"list".equalsIgnoreCase(args[0])) {
                if ("import".equalsIgnoreCase(args[0])) {
                    this.importConfiguration(sender, args);
                    return;
                } else if ("hitselect".equalsIgnoreCase(args[0])) {
                    if (args.length > 1 && "clear".equalsIgnoreCase(args[1])) {
                        dev.slinky.module.impl.HitSelectModule.Stats.clear();
                        SlinkyCommand.reply(sender, "hit select log cleared");
                        return;
                    }
                    for (String line : dev.slinky.module.impl.HitSelectModule.Stats.report()) {
                        SlinkyCommand.reply(sender, line);
                    }
                    return;
                } else if ("save".equalsIgnoreCase(args[0])) {
                    this.modules.setEnabled(this.requireModule(args, 1), this.requireModule(args, 1).isEnabled(), true);
                    SlinkyCommand.reply(sender, "configuration saved");
                    return;
                } else {
                    Module module = this.requireModule(args, 1);
                    if ("friend".equalsIgnoreCase(args[0]) && module instanceof FriendsModule) {
                        if (!this.modules.context().ready()) {
                            throw new IllegalArgumentException("Enter a world first");
                        }
                        if (args.length < 3) {
                            throw new IllegalArgumentException("usage: /slinky friend friends <add|remove|near|clear> [name|radius]");
                        }
                        SlinkyCommand.reply(sender, ((FriendsModule)module).command(this.modules.context(), args[2], args.length > 3 ? args[3] : ""));
                        this.modules.setEnabled(module, module.isEnabled(), true);
                        return;
                    } else if ("toggle".equalsIgnoreCase(args[0])) {
                        this.modules.toggle(module);
                        SlinkyCommand.reply(sender, module.getName() + " is " + (module.isEnabled() ? "enabled" : "disabled"));
                        return;
                    } else if ("settings".equalsIgnoreCase(args[0])) {
                        for (Setting<?> setting : module.getSettings()) {
                            SlinkyCommand.reply(sender, setting.getKey() + " = " + setting.format());
                        }
                        return;
                    } else {
                        if (!"set".equalsIgnoreCase(args[0])) throw new IllegalArgumentException(this.func_71518_a(sender));
                        if (args.length < 4) {
                            throw new IllegalArgumentException("usage: /slinky set <module> <key> <value>");
                        }
                        Setting<?> setting = module.findSetting(args[2]);
                        if (setting == null) {
                            throw new IllegalArgumentException("unknown setting " + args[2]);
                        }
                        setting.parseAndSet(SlinkyCommand.join(args, 3));
                        this.modules.setEnabled(module, module.isEnabled(), true);
                        SlinkyCommand.reply(sender, module.getName() + "." + setting.getKey() + " = " + setting.format());
                    }
                }
                return;
            } else {
                for (Module module : this.modules.all()) {
                    SlinkyCommand.reply(sender, (module.isEnabled() ? "[on] " : "[off] ") + module.getId() + " - " + module.getDescription());
                }
            }
            return;
        }
        catch (IllegalArgumentException var6) {
            SlinkyCommand.reply(sender, var6.getMessage());
        }
    }

    public List<String> func_180525_a(ICommandSender sender, String[] args, BlockPos pos) {
        Module module;
        if (args.length == 1) {
            return SlinkyCommand.func_71530_a((String[])args, (String[])new String[]{"list", "toggle", "settings", "set", "save", "import", "hitselect"});
        }
        if (args.length == 2) {
            ArrayList<String> ids = new ArrayList<String>();
            for (Module module2 : this.modules.all()) {
                ids.add(module2.getId());
            }
            return SlinkyCommand.func_71530_a((String[])args, (String[])ids.toArray(new String[ids.size()]));
        }
        if (args.length == 3 && "set".equalsIgnoreCase(args[0]) && (module = this.modules.find(args[1])) != null) {
            ArrayList<String> keys = new ArrayList<String>();
            for (Setting<?> setting : module.getSettings()) {
                keys.add(setting.getKey());
            }
            return SlinkyCommand.func_71530_a((String[])args, (String[])keys.toArray(new String[keys.size()]));
        }
        return Collections.emptyList();
    }

    private void importConfiguration(ICommandSender sender, String[] args) {
        try {
            String source;
            byte[] text;
            if (args.length < 2) {
                String clipboard = GuiScreen.func_146277_j();
                if (clipboard == null || clipboard.trim().isEmpty()) {
                    throw new IllegalArgumentException("the clipboard is empty");
                }
                text = clipboard.trim().getBytes(StandardCharsets.UTF_8);
                source = "the clipboard";
            } else {
                String name = SlinkyCommand.join(args, 1);
                Path file = SlinkyMod.slinkyDirectory().resolve("profiles").resolve(name);
                if (!Files.isRegularFile(file, new LinkOption[0])) {
                    file = Paths.get(name, new String[0]);
                }
                if (!Files.isRegularFile(file, new LinkOption[0])) {
                    throw new IllegalArgumentException("no file " + name);
                }
                text = Files.readAllBytes(file);
                source = file.getFileName().toString();
            }
            int records = ConfigStore.importText(this.modules, text);
            this.modules.persist();
            SlinkyCommand.reply(sender, "imported " + records + " modules from " + source);
        }
        catch (IOException var7) {
            throw new IllegalArgumentException("import failed: " + var7.getMessage());
        }
    }

    private Module requireModule(String[] args, int index) {
        if (args.length <= index) {
            throw new IllegalArgumentException("module id is required");
        }
        Module module = this.modules.find(args[index]);
        if (module == null) {
            throw new IllegalArgumentException("unknown module " + args[index]);
        }
        return module;
    }

    private static String join(String[] values, int start) {
        StringBuilder joined = new StringBuilder();
        for (int i = start; i < values.length; ++i) {
            if (joined.length() > 0) {
                joined.append(' ');
            }
            joined.append(values[i]);
        }
        return joined.toString();
    }

    private static void reply(ICommandSender sender, String text) {
        sender.func_145747_a((IChatComponent)new ChatComponentText("[Slinky] " + text));
    }
}

