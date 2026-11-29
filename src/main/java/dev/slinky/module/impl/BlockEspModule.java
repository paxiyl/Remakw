package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.numeric.NumericServices;
import dev.slinky.client.render.BlockMesh;
import dev.slinky.client.render.DrawPlan;
import dev.slinky.client.render.LoadedChunkAccess;
import dev.slinky.client.render.RenderAccess;
import dev.slinky.client.render.RenderConstants;
import dev.slinky.client.render.RenderEventPayload;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.setting.ColorSetting;
import dev.slinky.setting.NamedColorListSetting;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.SortedMap;
import java.util.TreeMap;
import net.minecraft.world.World;
import net.minecraft.world.chunk.Chunk;
import net.minecraft.world.chunk.storage.ExtendedBlockStorage;

public strictfp final class BlockEspModule
extends EvidenceModule {
    private final List<BlockMesh.Region> regions = new ArrayList<BlockMesh.Region>();
    private final SortedMap<Integer, ColorSetting.Value> policy = new TreeMap<Integer, ColorSetting.Value>((a, b) -> a - b);
    private boolean recollect;
    private boolean dirty;

    public BlockEspModule() {
        super("block_esp", "Block ESP", ModuleCategory.RENDER);
    }

    @Override
    public boolean listens(int t) {
        return t == 0 || t == 5 || t == 6 || t == 20 || t == 26;
    }

    private void refreshPolicy() {
        this.policy.clear();
        for (Object _e : (List)((NamedColorListSetting)this.findSetting("allowed_blocks")).get()) {
            NamedColorListSetting.Entry e = (NamedColorListSetting.Entry)_e;
            int id = LoadedChunkAccess.blockIdentifier(e.name);
            if (id == -1 || this.policy.containsKey(id)) continue;
            this.policy.put(id, e.color);
        }
    }

    @Override
    public boolean afterSettingControl(String key, ClientContext c) {
        if (!key.equals("allowed_blocks")) {
            return false;
        }
        this.release();
        this.refreshPolicy();
        this.recollect = true;
        return true;
    }

    @Override
    protected void onEnable(ClientContext c) {
        this.refreshPolicy();
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.release();
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        RenderEventPayload payload = RenderEventPayload.get(e);
        if (e.type == 20 && payload != null) {
            this.regionChanged(payload.world, payload.regionKind, payload.x, payload.y, payload.z, payload.blockId);
        } else if (e.type == 26) {
            this.release();
            this.policy.clear();
        } else if (e.type == 0) {
            if (c.inputReady() && this.dirty) {
                for (BlockMesh.Region region : this.regions) {
                    BlockMesh.rebuild(region);
                }
                this.dirty = false;
            }
            if (!c.ready()) {
                this.release();
            } else if (this.recollect) {
                this.release();
                this.collect(c);
                this.recollect = false;
            }
        } else if (e.type == 5) {
            if (e.module == this) {
                if (e.enabled) {
                    this.refreshPolicy();
                    if (c.ready()) {
                        this.collect(c);
                    }
                } else {
                    this.release();
                }
            }
        } else if (e.type == 6) {
            RenderAccess.submit(e, this.plan(e));
        }
    }

    public void regionChanged(ClientContext c, int kind, int x, int y, int z, int blockId) {
        this.regionChanged((World)(kind == 1 && c != null && c.minecraft() != null && c.ready() ? c.world() : null), kind, x, y, z, blockId);
    }

    public void regionChanged(World world, int kind, int x, int y, int z, int blockId) {
        if (this.isEnabled()) {
            if (Integer.compareUnsigned(kind, 2) < 0) {
                this.remove(x, z);
                if (kind == 1 && world != null) {
                    this.scan(world.func_72964_e(x, z));
                }
            } else if (kind == 2) {
                int cx = x >> 4;
                int cz = z >> 4;
                BlockMesh.Region region = this.find(cx, cz);
                ColorSetting.Value color = (ColorSetting.Value)this.policy.get(blockId);
                if (region == null) {
                    if (color == null) {
                        return;
                    }
                    region = new BlockMesh.Region(cx, cz);
                    this.insert(region);
                }
                BlockMesh.change(region, x - (cx << 4), y, z - (cz << 4), blockId, color);
                if (region.blocks.isEmpty()) {
                    this.remove(cx, cz);
                }
            }
        }
    }

    private BlockMesh.Region find(int x, int z) {
        for (BlockMesh.Region r : this.regions) {
            if (r.x != x || r.z != z) continue;
            return r;
        }
        return null;
    }

    private void insert(BlockMesh.Region region) {
        int i;
        for (i = 0; i < this.regions.size() && BlockMesh.compareRegion(region.x, region.z, this.regions.get((int)i).x, this.regions.get((int)i).z) > 0; ++i) {
        }
        this.regions.add(i, region);
    }

    private void remove(int x, int z) {
        BlockMesh.Region r = this.find(x, z);
        if (r != null) {
            r.release();
            this.regions.remove(r);
        }
    }

    private void collect(ClientContext c) {
        for (Chunk chunk : LoadedChunkAccess.loaded(c)) {
            this.scan(chunk);
        }
    }

    private void scan(Chunk chunk) {
        this.remove(chunk.field_76635_g, chunk.field_76647_h);
        BlockMesh.Region region = null;
        ExtendedBlockStorage[] sections = chunk.func_76587_i();
        for (int section = 0; section < 16; ++section) {
            List<BlockMesh.Position> found;
            if (sections[section] == null || (found = BlockMesh.scanPacked(section, sections[section].func_177487_g(), this.policy)).isEmpty()) continue;
            if (region == null) {
                region = new BlockMesh.Region(chunk.field_76635_g, chunk.field_76647_h);
                this.insert(region);
            }
            region.blocks.addAll(found);
        }
        if (region != null) {
            BlockMesh.rebuild(region);
        }
    }

    public DrawPlan plan(SemanticEvent e) {
        DrawPlan p = new DrawPlan().lineWidth(this.number("line_width"));
        long limit = BlockMesh.renderLimit(this.flag("should_limit_block_render"), this.number("block_render_limit"));
        double scale = RenderConstants.d(1392976);
        double cx = e.cameraX * scale;
        double cz = scale * e.cameraZ;
        double midpoint = RenderConstants.d(1392992);
        for (BlockMesh.Region region : this.regions) {
            if (NumericServices.hypot(cx - ((double)region.x + midpoint), cz - ((double)region.z + midpoint)) > (double)this.number("range")) continue;
            p.push().translate((float)((double)(region.x << 4) - e.cameraX), (float)(-e.cameraY), (float)((double)(region.z << 4) - e.cameraZ));
            long amount = Long.compareUnsigned(region.indices.length, limit) > 0 ? limit : (long)region.indices.length;
            int i = 0;
            while ((long)(i + 1) < amount) {
                int a = region.indices[i] & 0xFFFF;
                int b = region.indices[i + 1] & 0xFFFF;
                int color = region.colors[a];
                p.color((float)(color >>> 24 & 0xFF) / 255.0f, (float)(color >>> 16 & 0xFF) / 255.0f, (float)(color >>> 8 & 0xFF) / 255.0f, 1.0f).vertices(1, 3, region.vertices[a * 3], region.vertices[a * 3 + 1], region.vertices[a * 3 + 2], region.vertices[b * 3], region.vertices[b * 3 + 1], region.vertices[b * 3 + 2]);
                i += 2;
            }
            p.pop();
        }
        return p;
    }

    public List<BlockMesh.Region> regions() {
        return Collections.unmodifiableList(this.regions);
    }

    private void release() {
        for (BlockMesh.Region r : this.regions) {
            r.release();
        }
        this.regions.clear();
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.release();
        this.recollect = true;
    }
}

