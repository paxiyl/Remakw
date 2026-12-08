package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.RelationshipService;
import dev.slinky.client.SemanticEvent;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;

public final class AntiBotModule
extends EvidenceModule {
    private final Map<UUID, History> history = new HashMap<UUID, History>();
    private Object world;

    public AntiBotModule() {
        super("antibot", "Anti Bot", ModuleCategory.UTILITY);
    }

    public static boolean validName(String text) {
        for (int i = 0; i < text.length(); ++i) {
            char c = text.charAt(i);
            if (c == '\u00a7') {
                ++i;
                continue;
            }
            int upper = c & 0xFFDF;
            if ((upper - 65 & 0xFFFF) >= 26 && c != '_' && (c - 48 & 0xFFFF) >= 10) continue;
            return true;
        }
        return false;
    }

    @Override
    public boolean listens(int type) {
        return type == 0;
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        if (this.world != context.world()) {
            this.history.clear();
            this.world = context.world();
        }
        if (context.ready()) {
            for (EntityPlayer player : context.world().field_73010_i) {
                if (player == context.player()) continue;
                History entry = this.history.get(player.func_110124_au());
                if (entry == null) {
                    entry = new History();
                    this.history.put(player.func_110124_au(), entry);
                }
                entry.movement(player.field_70169_q, player.field_70166_s, player.field_70165_t, player.field_70161_v);
                boolean rejected = this.reject(context, player, entry);
                RelationshipService.set((Entity)player, 2, rejected);
            }
        }
    }

    private boolean reject(ClientContext context, EntityPlayer player, History entry) {
        if (this.flag("always_stationary") && 1.0 > entry.travelledSquared) {
            return true;
        }
        int mode = this.choice("invalid_uuid");
        if (mode == 0 || ((int)player.func_110124_au().getMostSignificantBits() & 0xF000) != 8192 || mode != 2 && !(1.0 > entry.travelledSquared)) {
            float threshold;
            if (this.flag("sleeping") && player.func_70608_bn()) {
                return true;
            }
            int age = player.field_70173_aa;
            if (this.flag("always_invis") && !entry.armorSeen) {
                if (player.func_98034_c((EntityPlayer)context.player())) {
                    boolean found = false;
                    for (int i = 0; i < 4; ++i) {
                        ItemStack armor = player.field_71071_by.field_70460_b[i];
                        if (armor == null || armor.func_77973_b() == null || Item.func_150891_b((Item)armor.func_77973_b()) == 0) continue;
                        found = true;
                        break;
                    }
                    if (!found) {
                        return true;
                    }
                }
                if (age >= 21) {
                    entry.armorSeen = true;
                }
            }
            if (0.0f < (threshold = this.number("min_age")) && !entry.ageAccepted) {
                if ((float)age < threshold) {
                    return true;
                }
                entry.ageAccepted = true;
            }
            if (this.flag("invalid_username") && !entry.nameAccepted) {
                entry.nameAccepted = AntiBotModule.validName(player.func_70005_c_());
                if (!entry.nameAccepted) {
                    return true;
                }
            }
            return false;
        }
        return true;
    }

    private void clear() {
        this.history.clear();
        this.world = null;
        RelationshipService.clear(2);
    }

    @Override
    protected void onDisable(ClientContext context) {
        this.clear();
    }

    @Override
    public void onWorldUnload(ClientContext context) {
        this.clear();
    }

    public static final class History {
        public double travelledSquared;
        public boolean armorSeen;
        public boolean ageAccepted;
        public boolean nameAccepted;

        public void movement(double previousX, double previousZ, double x, double z) {
            double dx = previousX - x;
            double dz = previousZ - z;
            double zSquared = dz * dz;
            double xSquared = dx * dx;
            this.travelledSquared += xSquared + zSquared;
        }
    }
}

