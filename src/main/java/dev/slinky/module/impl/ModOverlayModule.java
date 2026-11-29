package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.render.CanvasFonts;
import dev.slinky.client.render.DrawPlan;
import dev.slinky.client.render.RenderAccess;
import dev.slinky.client.render.RenderConstants;
import dev.slinky.client.render.RenderEventPayload;
import dev.slinky.client.render.RenderMath;
import dev.slinky.client.render.RenderModuleAccess;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.ModuleManager;
import dev.slinky.setting.ColorSetting;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public strictfp final class ModOverlayModule
extends EvidenceModule {
    private final ModuleManager manager;
    private final List<Row> rows = new ArrayList<Row>();
    private boolean dirty;
    private boolean measure;
    private int mask;
    private float timer;

    public ModOverlayModule(ModuleManager manager) {
        super("mod_overlay", "Mod Overlay", ModuleCategory.RENDER);
        this.manager = manager;
    }

    @Override
    public boolean listens(int t) {
        return t == 0 || t == 5 || t == 9 || t == 10 || t == 11 || t == 24;
    }

    private boolean category(Module m) {
        switch (RenderModuleAccess.category(m)) {
            case 0: {
                return this.flag("show_combat");
            }
            case 1: {
                return this.flag("show_move");
            }
            case 2: {
                return this.flag("show_visual");
            }
            case 3: {
                return this.flag("show_block");
            }
            case 4: {
                return this.flag("show_utility");
            }
        }
        return true;
    }

    private boolean eligible(Module m, boolean requireEnabled) {
        return !(requireEnabled && !m.isEnabled() || (RenderModuleAccess.observedFlags(m) & 4) != 0 || this.flag("require_bound") && m.getBinding() == 0 || !this.category(m));
    }

    private void text(Row row) {
        String status;
        row.name = ModOverlayModule.bounded(this.flag("lowercase") ? ModOverlayModule.lowercase(row.module.getName()) : row.module.getName(), 19);
        String string = status = this.flag("show_details") ? RenderModuleAccess.status(row.module) : null;
        row.status = status == null ? "" : ModOverlayModule.bounded(this.flag("lowercase") ? ModOverlayModule.lowercase(status) : status, 31);
    }

    private static String bounded(String text, int max) {
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        return bytes.length <= max ? text : new String(bytes, 0, max, StandardCharsets.UTF_8);
    }

    private static String lowercase(String source) {
        StringBuilder out = new StringBuilder(source.length());
        for (int i = 0; i < source.length(); ++i) {
            char c = source.charAt(i);
            out.append(c >= 'A' && c <= 'Z' ? (char)(c + 32) : c);
        }
        return out.toString();
    }

    private void append(Module module) {
        Row row = new Row(module);
        this.text(row);
        this.rows.add(row);
    }

    public void refresh() {
        for (Row row : this.rows) {
            if (this.eligible(row.module, false)) continue;
            row.enabled = false;
        }
        for (Module m : this.manager.all()) {
            if (!this.eligible(m, true)) continue;
            Row existing = null;
            for (Row rowx : this.rows) {
                if (rowx.module != m) continue;
                existing = rowx;
                break;
            }
            if (existing != null) {
                existing.enabled = true;
                continue;
            }
            this.append(m);
        }
        this.measure = true;
    }

    public void control(Module module, boolean enabled) {
        this.timer = Float.intBitsToFloat(1045220557);
        if (module != this) {
            for (Row row : this.rows) {
                if (row.module != module) continue;
                if (!enabled) {
                    row.enabled = false;
                } else if (this.eligible(module, false)) {
                    row.enabled = true;
                }
                return;
            }
            if (enabled && this.eligible(module, true)) {
                this.append(module);
                this.measure = true;
            }
        } else {
            this.rows.clear();
            if (enabled) {
                for (Module m : this.manager.all()) {
                    if (!this.eligible(m, true)) continue;
                    this.append(m);
                }
                this.measure = true;
            }
        }
    }

    public void collect(ClientContext c) {
        int next = (this.flag("show_combat") ? 1 : 0) + (this.flag("show_move") ? 2 : 0) + (this.flag("show_block") ? 4 : 0) + (this.flag("show_visual") ? 8 : 0);
        int n = this.flag("require_bound") ? 32 : 0;
        boolean oldDirty = this.dirty;
        if (this.mask != (next |= (this.flag("show_utility") ? 16 : 0) | n) || oldDirty) {
            this.refresh();
            this.mask = next;
            this.dirty = false;
        }
        if (oldDirty || !c.inputReady()) {
            for (Row row : this.rows) {
                this.text(row);
            }
            this.measure = true;
        }
    }

    public int redrawFlags(int old) {
        return old | (!this.measure && !(this.timer > 0.0f) && !this.animating() ? 1 : 3);
    }

    private boolean animating() {
        float cap = RenderConstants.f(1383528);
        for (Row row : this.rows) {
            if (row.enabled && row.progress == cap) continue;
            return true;
        }
        return false;
    }

    public void settingAction(int kind) {
        if (kind == 0) {
            this.dirty = true;
        }
    }

    @Override
    public boolean afterSettingControl(String key, ClientContext c) {
        this.dirty = true;
        return false;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        RenderEventPayload payload = RenderEventPayload.get(e);
        if (e.type == 9 && payload != null) {
            payload.redrawFlags = this.redrawFlags(payload.redrawFlags);
        } else if (e.type == 11 && payload != null) {
            this.settingAction(payload.action);
        } else if (e.type == 0) {
            this.collect(c);
        } else if (e.type == 5 && e.module != null) {
            this.control(e.module, e.enabled);
        } else if (e.type == 24 && this.flag("require_bound")) {
            this.refresh();
        } else if (e.type == 10) {
            RenderAccess.submit(e, this.plan(c, (float)e.elapsedSeconds));
        }
    }

    public DrawPlan plan(ClientContext c, float elapsed) {
        return this.plan(c.minecraft().field_71443_c, elapsed);
    }

    public DrawPlan plan(float screen, float elapsed) {
        DrawPlan var5;
        try (CanvasFonts.GuiFaceScope face = CanvasFonts.guiFace();){
            var5 = this.planWithFace(screen, elapsed);
        }
        return var5;
    }

    private DrawPlan planWithFace(float screen, float elapsed) {
        float font = this.number("text_size");
        if (this.timer > 0.0f) {
            this.timer -= elapsed;
        }
        double rate = RenderConstants.d(1383520);
        double increase = (double)elapsed * rate;
        double decrease = Double.longBitsToDouble(Double.doubleToRawLongBits(elapsed) ^ RenderConstants.l(1383504)) * rate;
        float cap = RenderConstants.f(1383528);
        for (int i = 0; i < this.rows.size(); ++i) {
            Row row = this.rows.get(i);
            if (row.enabled) {
                if (row.progress == cap) continue;
                row.progress = RenderMath.min(cap, (float)((double)row.progress + increase));
                continue;
            }
            row.progress = (float)((double)row.progress + decrease);
            if (row.progress > 0.0f) continue;
            this.rows.remove(i);
        }
        float gap = RenderConstants.f(1383532);
        if (this.measure) {
            for (Row row : this.rows) {
                float[] bounds = new float[4];
                CanvasFonts.bounds(row.name, 0.0f, 0.0f, font, 9, bounds);
                row.width = bounds[2];
                row.height = bounds[3];
                if (row.status.isEmpty()) continue;
                CanvasFonts.bounds(row.status, 0.0f, 0.0f, font, 9, bounds);
                row.width = bounds[2] + gap + row.width;
            }
            Collections.sort(this.rows, (a, b) -> b.width > a.width ? 1 : (a.width > b.width ? -1 : a.name.compareTo(b.name)));
            this.measure = false;
        }
        float y = 0.0f;
        DrawPlan p = new DrawPlan().canvas();
        for (int ix = 0; ix < this.rows.size(); ++ix) {
            Row rowx = this.rows.get(ix);
            float alpha = rowx.progress == cap ? cap : RenderMath.smooth(rowx.progress);
            float corner = this.number("bg_rounding");
            if (ix + 1 < this.rows.size()) {
                corner = RenderMath.min(rowx.width - this.rows.get((int)(ix + 1)).width, corner);
            }
            corner = RenderMath.max(0.0f, corner);
            float px = this.number("padding_x");
            float twiceX = px + px;
            float py = this.number("padding_y");
            float barX = screen - twiceX - rowx.width * alpha;
            float barWidth = twiceX + rowx.width;
            float barHeight = py + py + rowx.height;
            p.color(0.0f, 0.0f, 0.0f, Float.intBitsToFloat(0x3F333333) * alpha).rectVarying(barX, y, barWidth, barHeight, 0.0f, 0.0f, 0.0f, corner);
            float textY = py + y;
            float textX = screen - px - rowx.width * alpha;
            float end = p.canvasText(rowx.name, textX, textY, ModOverlayModule.argb(this.color("name_color"), alpha), font, 9);
            if (!rowx.status.isEmpty()) {
                p.canvasText(rowx.status, end + gap, textY, ModOverlayModule.argb(this.color("details_color"), alpha), font, 9);
            }
            py = this.number("padding_y");
            y += alpha * (py + py + rowx.height);
        }
        return p;
    }

    private static int argb(ColorSetting.Value color, float alpha) {
        return (int)(alpha * 255.0f) << 24 | color.argb() & 0xFFFFFF;
    }

    public List<Row> rows() {
        return Collections.unmodifiableList(this.rows);
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.rows.clear();
        this.dirty = true;
    }

    public strictfp static final class Row {
        public final Module module;
        public String name;
        public String status;
        public float width;
        public float height;
        public float progress;
        public boolean enabled = true;

        private Row(Module module) {
            this.module = module;
        }
    }
}

