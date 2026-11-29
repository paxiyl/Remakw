package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.RelationshipService;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.render.RenderEventPayload;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.ModuleManager;
import dev.slinky.setting.StringListSetting;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.UUID;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.util.MovingObjectPosition;

public final class FriendsModule
extends EvidenceModule {
    private final SortedMap<String, byte[]> records = new TreeMap<String, byte[]>();
    private List<String> loaded = Collections.emptyList();

    public FriendsModule() {
        super("friends", "Friends", ModuleCategory.UTILITY);
    }

    @Override
    public boolean settingVisible(String key) {
        return !key.equals("friends");
    }

    private static int digit(int c) {
        int decimal = c - 48 & 0xFF;
        if (decimal < 10) {
            return decimal;
        }
        return (c - 97 & 0xFF) < 26 ? c + 169 & 0xFF : -1;
    }

    public static byte[] decodeRecord(String text) {
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        if (bytes.length < 48) {
            return null;
        }
        byte[] record = new byte[32];
        block0: for (int end : new int[]{16, 24}) {
            int i;
            int n = i = end == 16 ? 0 : 16;
            while (i < end) {
                int high = FriendsModule.digit(bytes[i * 2] & 0xFF);
                int low = FriendsModule.digit(bytes[i * 2 + 1] & 0xFF);
                if (high < 0 || low < 0) continue block0;
                record[i] = (byte)(high << 4 | low);
                ++i;
            }
        }
        return record;
    }

    public static String encodeRecord(byte[] record, int length) {
        StringBuilder result = new StringBuilder();
        String digits = "0123456789abcdef";
        for (int i = 0; i < length; ++i) {
            result.append(digits.charAt((record[i] & 0xFF) >>> 4));
            result.append(digits.charAt(record[i] & 0xF));
        }
        return result.toString();
    }

    private static byte[] record(UUID uuid, long timestamp) {
        return ByteBuffer.allocate(32).order(ByteOrder.LITTLE_ENDIAN).putLong(uuid.getMostSignificantBits()).putLong(uuid.getLeastSignificantBits()).putLong(timestamp).putLong(0L).array();
    }

    private void load() {
        List<String> values = this.names("friends");
        if (!values.equals(this.loaded)) {
            this.records.clear();
            for (String name : values) {
                byte[] r = FriendsModule.decodeRecord(name);
                if (r == null || this.records.containsKey(FriendsModule.encodeRecord(r, 16))) continue;
                this.records.put(FriendsModule.encodeRecord(r, 16), r);
            }
            this.loaded = new ArrayList<String>(values);
        }
    }

    private void store() {
        ArrayList<String> values = new ArrayList<String>();
        for (byte[] r : this.records.values()) {
            values.add(FriendsModule.encodeRecord(r, 24));
        }
        ((StringListSetting)this.findSetting("friends")).set(values);
        this.loaded = new ArrayList<String>(values);
    }

    public void toggle(EntityPlayer player) {
        this.toggleRecord(player);
    }

    private Boolean toggleRecord(EntityPlayer player) {
        boolean added;
        this.load();
        byte[] r = FriendsModule.record(player.func_110124_au(), System.currentTimeMillis() / 1000L);
        String key = FriendsModule.encodeRecord(r, 16);
        boolean bl = added = !this.records.containsKey(key);
        if (!added) {
            this.records.remove(key);
        } else {
            if ((RelationshipService.flags((Entity)player) & 2) != 0) {
                return null;
            }
            this.records.put(key, r);
        }
        this.store();
        return added;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    public void middleClickAction(ClientContext context, ModuleManager manager) {
        Boolean added;
        MovingObjectPosition hit;
        if (this.flag("middle_click_add") && (hit = context.minecraft().field_71476_x) != null && hit.field_72308_g instanceof EntityPlayer && (added = this.toggleRecord((EntityPlayer)hit.field_72308_g)) != null) {
            SemanticEvent event = new SemanticEvent(19);
            RenderEventPayload payload = RenderEventPayload.attach(event);
            payload.friendAdded = added;
            try {
                manager.dispatch(event);
            }
            finally {
                RenderEventPayload.detach(event);
            }
            manager.persist();
        }
    }

    public String command(ClientContext context, String action, String argument) {
        this.load();
        if (action.equals("clear")) {
            int count = this.records.size();
            this.records.clear();
            this.store();
            return "\u00a7aRemoved " + count + " friend" + (count == 1 ? "" : "s") + ".";
        }
        if (action.equals("near")) {
            long radius = Long.parseUnsignedLong(argument);
            double distance = (double)(radius & Long.MAX_VALUE) + (radius < 0L ? 9.223372036854776E18 : 0.0);
            int added = 0;
            for (EntityPlayer player : context.world().field_73010_i) {
                boolean fresh;
                if (player == context.player() || (RelationshipService.flags((Entity)player) & 2) != 0 || !(player.func_70068_e((Entity)context.player()) <= distance * distance)) continue;
                byte[] r = FriendsModule.record(player.func_110124_au(), 0L);
                String key = FriendsModule.encodeRecord(r, 16);
                boolean bl = fresh = !this.records.containsKey(key);
                if (fresh) {
                    this.records.put(key, r);
                }
                added += fresh ? 1 : 0;
            }
            this.store();
            return "\u00a7aAdded " + added + " friend" + (added == 1 ? "" : "s") + ".";
        }
        if (argument.getBytes(StandardCharsets.UTF_8).length >= 17) {
            return "\u00a7cUsername is too long.";
        }
        EntityPlayer found = null;
        for (EntityPlayer playerx : context.world().field_73010_i) {
            if (playerx == context.player() || !FriendsModule.asciiPrefix(playerx.func_70005_c_(), argument)) continue;
            if (found != null) {
                return "\u00a7cFound multiple names starting with '" + argument + "'.";
            }
            found = playerx;
        }
        if (found == null) {
            return "\u00a7cPlayer not found.";
        }
        byte[] r = FriendsModule.record(found.func_110124_au(), 0L);
        String key = FriendsModule.encodeRecord(r, 16);
        if (action.equals("add")) {
            if (!this.records.containsKey(key)) {
                this.records.put(key, r);
            }
            this.store();
            return "\u00a7aAdded " + found.func_70005_c_() + " as friend.";
        }
        if (action.equals("remove")) {
            this.records.remove(key);
            this.store();
            return "\u00a7aRemoved " + found.func_70005_c_() + " as friend.";
        }
        throw new IllegalArgumentException("friend action must be add, remove, near, or clear");
    }

    private static boolean asciiPrefix(String text, String prefix) {
        byte[] a = text.getBytes(StandardCharsets.UTF_8);
        byte[] b = prefix.getBytes(StandardCharsets.UTF_8);
        if (b.length > a.length) {
            return false;
        }
        for (int i = 0; i < b.length; ++i) {
            int x = a[i] & 0xFF;
            int y = b[i] & 0xFF;
            if (x >= 65 && x <= 90) {
                x += 32;
            }
            if (y >= 65 && y <= 90) {
                y += 32;
            }
            if (x == y) continue;
            return false;
        }
        return true;
    }

    @Override
    public boolean listens(int type) {
        return type == 0;
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        if (context.ready()) {
            this.load();
            long time = System.currentTimeMillis() / 1000L;
            for (EntityPlayer player : context.world().field_73010_i) {
                if (player == context.player()) continue;
                byte[] r = (byte[])this.records.get(FriendsModule.encodeRecord(FriendsModule.record(player.func_110124_au(), 0L), 16));
                RelationshipService.set((Entity)player, 4, r != null);
                if (r == null) continue;
                ByteBuffer.wrap(r).order(ByteOrder.LITTLE_ENDIAN).putLong(16, time);
            }
            this.store();
        }
    }

    @Override
    protected void onDisable(ClientContext context) {
        RelationshipService.clear(4);
    }

    @Override
    public void onWorldUnload(ClientContext context) {
        RelationshipService.clear(4);
    }
}

