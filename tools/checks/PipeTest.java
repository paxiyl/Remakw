import dev.slinky.client.packet.PacketPipeline;
import io.netty.buffer.Unpooled;
import io.netty.channel.embedded.EmbeddedChannel;
import io.netty.channel.*;
import java.util.*;

public class PipeTest {
    public static void main(String[] a) {
        long[] now = {0};
        // stand-in packet type is not net.minecraft Packet, so classify via our own Dispatch on Strings
        PacketPipeline.Dispatch d = (pkt, out, age, seq) -> {
            String s = (String) pkt;
            if (s.startsWith("hold")) return age < 50 ? 1 : 0;
            if (s.startsWith("drop")) return age < 20 ? 1 : 2;
            return 0;
        };
        PacketPipeline p = new PacketPipeline(() -> now[0], d);
        EmbeddedChannel ch = new EmbeddedChannel(new ChannelInboundHandlerAdapter());
        ch.pipeline().addLast(p);
        ch.writeOutbound("hold1"); ch.writeOutbound("drop2"); ch.writeOutbound("hold3"); ch.writeOutbound("pass4");
        System.out.println("immediately written: " + ch.outboundMessages() + " retained=" + p.retained(true));
        now[0] = 25; p.run();
        System.out.println("t=25 written: " + ch.outboundMessages() + " retained=" + p.retained(true));
        now[0] = 60; p.run();
        System.out.println("t=60 written: " + ch.outboundMessages() + " retained=" + p.retained(true));
    }
}
