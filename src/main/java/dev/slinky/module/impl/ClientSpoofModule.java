package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.packet.NetworkSendAdapter;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import io.netty.buffer.Unpooled;
import java.util.Map;
import net.minecraft.network.PacketBuffer;
import net.minecraft.network.play.client.C17PacketCustomPayload;

public final class ClientSpoofModule
extends EvidenceModule {
    public ClientSpoofModule() {
        super("clientspoof", "Client Spoof", ModuleCategory.UTILITY);
    }

    @Override
    public boolean listens(int type) {
        return type == 23;
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        C17PacketCustomPayload payload;
        if (event.type == 23 && event.packet instanceof C17PacketCustomPayload && "MC|Brand".equals((payload = (C17PacketCustomPayload)event.packet).func_149559_c())) {
            event.cancelled = true;
            PacketBuffer buffer = new PacketBuffer(Unpooled.buffer());
            buffer.func_180714_a("vanilla");
            NetworkSendAdapter.sendDirect(event.receiver, new C17PacketCustomPayload("MC|Brand", buffer));
        }
    }

    public static void stripModTags(Map<String, String> modTags) {
        modTags.remove("slinkysemantic");
    }
}

