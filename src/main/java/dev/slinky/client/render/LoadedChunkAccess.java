package dev.slinky.client.render;

import dev.slinky.client.ClientContext;
import dev.slinky.client.ItemPolicyService;
import dev.slinky.inject.ReflectionHelper;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.block.Block;
import net.minecraft.client.multiplayer.ChunkProviderClient;
import net.minecraft.world.chunk.Chunk;

public final class LoadedChunkAccess {
    private static final Field LIST = ReflectionHelper.findField(ChunkProviderClient.class, "chunkListing", "field_73237_c");

    private LoadedChunkAccess() {
    }

    public static List<Chunk> loaded(ClientContext c) {
        try {
            return new ArrayList<Chunk>((List)LIST.get(c.world().func_72863_F()));
        }
        catch (IllegalAccessException var2) {
            throw new IllegalStateException(var2);
        }
    }

    public static int blockIdentifier(String name) {
        int id = ItemPolicyService.identifier(name);
        if (id >= 0 && id < 256 && Block.func_149729_e((int)id) != null) {
            return id;
        }
        Block block = Block.func_149684_b((String)name);
        return block == null ? -1 : Block.func_149682_b((Block)block);
    }
}

