package dev.slinky.script;

import net.minecraft.network.Packet;
import net.minecraft.network.play.client.*;
import net.minecraft.network.play.server.*;

public class ScriptPackets extends ScriptApi {

    public static ScriptApi.CPacket wrapSent(Packet packet) {
        ScriptApi.CPacket cPacket;
        try {
            cPacket = packet instanceof C0APacketAnimation ? new ScriptApi.C0A((byte) 0, (C0APacketAnimation) packet)
                    : (packet instanceof C0BPacketEntityAction ? new ScriptApi.C0B((byte) 0, (C0BPacketEntityAction) packet)
                    : (packet instanceof C0DPacketCloseWindow ? new ScriptApi.C0D((byte) 0, (C0DPacketCloseWindow) packet)
                    : (packet instanceof C0EPacketClickWindow ? new ScriptApi.C0E((byte) 0, (C0EPacketClickWindow) packet)
                    : (packet instanceof C0FPacketConfirmTransaction ? new ScriptApi.C0F((byte) 0, (C0FPacketConfirmTransaction) packet)
                    : (packet instanceof C01PacketChatMessage ? new ScriptApi.C01((byte) 0, (C01PacketChatMessage) packet)
                    : (packet instanceof C02PacketUseEntity ? new ScriptApi.C02((byte) 0, (C02PacketUseEntity) packet)
                    : (packet instanceof C03PacketPlayer ? new ScriptApi.C03((byte) 0, (C03PacketPlayer) packet)
                    : (packet instanceof C07PacketPlayerDigging ? new ScriptApi.C07((byte) 0, (C07PacketPlayerDigging) packet)
                    : (packet instanceof C08PacketPlayerBlockPlacement ? new ScriptApi.C08((byte) 0, (C08PacketPlayerBlockPlacement) packet)
                    : (packet instanceof C09PacketHeldItemChange ? new ScriptApi.C09((byte) 0, (C09PacketHeldItemChange) packet)
                    : (packet instanceof C10PacketCreativeInventoryAction ? new ScriptApi.C10((byte) 0, (C10PacketCreativeInventoryAction) packet)
                    : (packet instanceof C13PacketPlayerAbilities ? new ScriptApi.C13((byte) 0, (C13PacketPlayerAbilities) packet)
                    : (packet instanceof C16PacketClientStatus ? new ScriptApi.C16((byte) 0, (C16PacketClientStatus) packet)
                    : new ScriptApi.CPacket(packet))))))))))))));
        } catch (Exception exception) {
            cPacket = null;
        }
        return cPacket;
    }

    public static ScriptApi.SPacket wrapReceived(Packet packet) {
        ScriptApi.SPacket sPacket;
        try {
            sPacket = packet instanceof S06PacketUpdateHealth ? new ScriptApi.S06((S06PacketUpdateHealth) packet)
                    : (packet instanceof S08PacketPlayerPosLook ? new ScriptApi.S08((S08PacketPlayerPosLook) packet)
                    : (packet instanceof S09PacketHeldItemChange ? new ScriptApi.S09((S09PacketHeldItemChange) packet)
                    : (packet instanceof S12PacketEntityVelocity ? new ScriptApi.S12((S12PacketEntityVelocity) packet)
                    : (packet instanceof S23PacketBlockChange ? new ScriptApi.S23((S23PacketBlockChange) packet)
                    : (packet instanceof S27PacketExplosion ? new ScriptApi.S27((S27PacketExplosion) packet)
                    : (packet instanceof S29PacketSoundEffect ? new ScriptApi.S29((S29PacketSoundEffect) packet)
                    : (packet instanceof S2APacketParticles ? new ScriptApi.S2A((S2APacketParticles) packet)
                    : (packet instanceof S3EPacketTeams ? new ScriptApi.S3E((S3EPacketTeams) packet)
                    : new ScriptApi.SPacket(packet)))))))));
        } catch (Exception exception) {
            sPacket = null;
        }
        return sPacket;
    }
}
