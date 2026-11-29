package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.RelationshipService;
import dev.slinky.client.SemanticEvent;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import net.minecraft.client.network.NetworkPlayerInfo;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.scoreboard.ScorePlayerTeam;
import net.minecraft.util.ChatComponentText;
import net.minecraft.util.IChatComponent;

/**
 * Teams - mark players as teammates when their TAB list name color matches the local player's TAB name color.
 * Relationship flag bit 1 is used by AimAssist / ESP / etc. to skip friendlies.
 */
public final class TeamsModule
extends EvidenceModule {
    public static final String[] COLORS = new String[]{"Black", "Dark blue", "Dark green", "Dark aqua", "Dark red", "Dark purple", "Gold", "Light gray", "Dark gray", "Light blue", "Light green", "Light aqua", "Light red", "Light purple", "Yellow", "White"};

    public TeamsModule() {
        super("teams", "Teams", ModuleCategory.UTILITY);
    }

    private static boolean colorCode(char c) {
        return c >= '0' && c <= '9' || c >= 'a' && c <= 'f' || c == 'r';
    }

    private static boolean nameCharacter(char c) {
        return c == '_' || c >= '0' && c <= '9' || c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z';
    }

    /** First formatting color code that appears before a name character. */
    public static char prefixColor(String text) {
        if (text == null || text.isEmpty()) {
            return '\u0000';
        }
        char result = '\u0000';
        boolean section = false;
        for (int i = 0; i < text.length(); ++i) {
            char c = text.charAt(i);
            if (c == '\u00a7') {
                section = true;
                continue;
            }
            if (section) {
                section = false;
                if (TeamsModule.colorCode(c)) {
                    result = c;
                }
                continue;
            }
            if (TeamsModule.nameCharacter(c)) {
                return result;
            }
        }
        return result;
    }

    /** Last color code in the string (for trailing formatted display names). */
    public static char trailingColor(String text) {
        if (text == null || text.isEmpty()) {
            return 'f';
        }
        char selected = '\u0000';
        boolean valid = false;
        for (int i = text.length() - 1; i >= 0; --i) {
            char c = text.charAt(i);
            if (c == '\u00a7') {
                if (valid) {
                    return selected;
                }
                valid = false;
                continue;
            }
            valid = TeamsModule.colorCode(c);
            if (valid) {
                selected = c;
            }
        }
        return selected != '\u0000' ? selected : 'f';
    }

    /** Color from entity display name / custom name. */
    public static char entityColor(Entity entity) {
        if (entity == null) {
            return 'f';
        }
        char initial = TeamsModule.prefixColor(entity.func_70005_c_());
        if (initial != '\u0000') {
            return initial;
        }
        IChatComponent component = entity.func_145748_c_();
        if (component instanceof ChatComponentText) {
            return TeamsModule.trailingColor(((ChatComponentText)component).func_150265_g());
        }
        if (component != null) {
            char fromFormatted = TeamsModule.prefixColor(component.func_150254_d());
            if (fromFormatted != '\u0000') {
                return fromFormatted;
            }
            return TeamsModule.trailingColor(component.func_150260_c());
        }
        return 'f';
    }

    /**
     * Resolve the TAB-list color for a player:
     * 1) Scoreboard team color prefix (most common for server teams)
     * 2) Custom TAB display name formatting
     * 3) Fallback to entity name color
     */
    public static char tabColor(ClientContext context, EntityPlayer player) {
        if (context == null || player == null || context.minecraft() == null || context.minecraft().func_147114_u() == null) {
            return TeamsModule.entityColor(player);
        }
        NetworkPlayerInfo info = context.minecraft().func_147114_u().func_175102_a(player.func_110124_au());
        if (info == null) {
            return TeamsModule.entityColor(player);
        }
        // Scoreboard team prefix (TAB team color)
        ScorePlayerTeam team = info.func_178850_i();
        if (team != null) {
            String prefix = team.func_96668_e();
            char code = TeamsModule.prefixColor(prefix);
            if (code == '\u0000' && prefix != null && !prefix.isEmpty()) {
                code = TeamsModule.trailingColor(prefix);
            }
            if (code != '\u0000') {
                return code;
            }
            // Team chat formatting color (EnumChatFormatting)
            try {
                Object formatting = team.getClass().getMethod("func_178775_l").invoke(team);
                if (formatting != null) {
                    String asText = String.valueOf(formatting);
                    char fromFmt = TeamsModule.prefixColor(asText);
                    if (fromFmt == '\u0000') {
                        fromFmt = TeamsModule.trailingColor(asText);
                    }
                    if (fromFmt != '\u0000') {
                        return fromFmt;
                    }
                }
            } catch (Throwable ignored) {
            }
        }
        // Custom display name shown in TAB
        IChatComponent display = info.func_178854_k();
        if (display != null) {
            String formatted = display.func_150254_d();
            char code = TeamsModule.prefixColor(formatted);
            if (code != '\u0000') {
                return code;
            }
            code = TeamsModule.trailingColor(formatted);
            if (code != '\u0000') {
                return code;
            }
            if (display instanceof ChatComponentText) {
                code = TeamsModule.trailingColor(((ChatComponentText)display).func_150265_g());
                if (code != '\u0000') {
                    return code;
                }
            }
        }
        return TeamsModule.entityColor(player);
    }

    private static int colorIndex(char code) {
        int low = Character.toLowerCase(code) & 0xFF;
        if (low >= '0' && low <= '9') {
            return low - '0';
        }
        if (low >= 'a' && low <= 'f') {
            return 10 + (low - 'a');
        }
        return -1;
    }

    @Override
    public boolean listens(int type) {
        return type == 0;
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        if (!context.ready() || context.player() == null || context.world() == null) {
            return;
        }

        // Always resolve local player from TAB list color
        char owner = TeamsModule.tabColor(context, context.player());
        if (owner == '\u0000') {
            owner = 'f';
        }

        boolean matchSelf = this.flag("match_self_color");

        for (EntityPlayer player : context.world().field_73010_i) {
            if (player == context.player()) {
                continue;
            }

            char code = TeamsModule.tabColor(context, player);
            if (code == '\u0000') {
                code = 'f';
            }

            boolean member = false;
            // Primary rule: same TAB name color as local player => teammate
            if (matchSelf && code == owner) {
                member = true;
            }

            // Optional extra: explicit color list
            if (!member) {
                int index = TeamsModule.colorIndex(code);
                if (index >= 0 && index < COLORS.length) {
                    member = this.names("team_colors").contains(COLORS[index]);
                }
            }

            // Flag bit 1 = team; combat/ESP treat (flags & 7) != 0 as non-hostile
            RelationshipService.set((Entity)player, 1, member);
        }
    }

    @Override
    protected void onDisable(ClientContext context) {
        RelationshipService.clear(1);
    }

    @Override
    public void onWorldUnload(ClientContext context) {
        RelationshipService.clear(1);
    }
}
