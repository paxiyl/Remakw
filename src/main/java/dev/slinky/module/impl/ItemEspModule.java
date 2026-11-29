package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.ItemPolicyService;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.render.DrawPlan;
import dev.slinky.client.render.RenderAccess;
import dev.slinky.client.render.RenderConstants;
import dev.slinky.client.render.RenderMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.setting.ColorSetting;
import dev.slinky.setting.NamedColorListSetting;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.SortedMap;
import java.util.TreeMap;
import net.minecraft.entity.Entity;
import net.minecraft.entity.item.EntityItem;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;

public strictfp final class ItemEspModule
extends EvidenceModule {
    private final List<Row> rows = new ArrayList<Row>();
    private final SortedMap<Integer, ColorSetting.Value> policy = new TreeMap<Integer, ColorSetting.Value>((a, b) -> a - b);

    public ItemEspModule() {
        super("item_esp", "ItemEsp+", ModuleCategory.RENDER);
    }

    @Override
    public boolean listens(int t) {
        return t == 6 || t == 18 || t == 26;
    }

    private void refreshPolicy() {
        this.policy.clear();
        List list = (List)((NamedColorListSetting)this.findSetting("allowed_items")).get();
        for (Object o : list) {
            NamedColorListSetting.Entry e = (NamedColorListSetting.Entry)o;
            int id = ItemPolicyService.identifier(e.name);
            if (id == -1 || this.policy.containsKey(id)) continue;
            this.policy.put(id, e.color);
        }
    }

    @Override
    public boolean afterSettingControl(String key, ClientContext c) {
        if (key.equals("allowed_items")) {
            this.refreshPolicy();
            return true;
        }
        return false;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == 26) {
            this.policy.clear();
            this.rows.clear();
        } else if (e.type == 18) {
            this.update(c);
        } else if (c.ready()) {
            RenderAccess.submit(e, this.plan(c, e));
        }
    }

    private void update(ClientContext c) {
        this.rows.clear();
        this.refreshPolicy();
        if (c.ready()) {
            double[] self = RenderAccess.position((Entity)c.player());
            float range = this.number("range");
            for (Entity raw : c.world().field_72996_f) {
                ItemStack stack;
                EntityItem entity;
                double[] position;
                if (!(raw instanceof EntityItem) || raw.field_70128_L || RenderMath.distanceSquared(position = RenderAccess.position((Entity)(entity = (EntityItem)raw)), self) > (double)(range * range) || (stack = entity.func_92059_d()) == null || stack.field_77994_a <= 0 || stack.func_77973_b() == null) continue;
                int id = Item.func_150891_b((Item)stack.func_77973_b());
                ColorSetting.Value color = (ColorSetting.Value)this.policy.get(id);
                if (color == null) {
                    if (!this.flag("highlight_all")) continue;
                    color = this.color("default_color");
                }
                this.rows.add(new Row(RenderAccess.previous((Entity)entity), position, color, id, stack.field_77994_a));
            }
            ItemEspModule.mergeCounts(this.rows, 0.25);
            for (Row row : this.rows) {
                row.label = this.flag("show_count") ? Integer.toString(row.quantity) : null;
            }
        }
    }

    public static void mergeCounts(List<Row> rows, double threshold) {
        for (int i = 0; i < rows.size(); ++i) {
            Row a = rows.get(i);
            for (int j = rows.size() - 1; j > i; --j) {
                Row b = rows.get(j);
                if (a.id != b.id || RenderMath.distanceSquared(a.position, b.position) > threshold * threshold) continue;
                a.quantity += b.quantity;
                rows.remove(j);
            }
        }
    }

    public DrawPlan plan(ClientContext c, SemanticEvent e) {
        DrawPlan p = new DrawPlan();
        float size = RenderConstants.f(1393448);
        double offset = RenderConstants.d(1393440);
        for (Row row : this.rows) {
            double[] pos = RenderMath.subtract(RenderMath.lerp(row.previous, row.position, (double)e.timerRenderPartialTicks), new double[]{e.cameraX, e.cameraY, e.cameraZ});
            p.push().translate((float)pos[0], (float)(pos[1] + offset), (float)pos[2]).scale(size, size, size).color(row.color, RenderConstants.f(1393452)).graphics(168960).pop();
        }
        if (this.flag("show_count")) {
            float pitch = c.minecraft().func_175606_aa().field_70125_A;
            float yaw = Float.intBitsToFloat(Float.floatToRawIntBits(c.minecraft().func_175606_aa().field_70177_z) ^ RenderConstants.i(1393472));
            float one = RenderConstants.f(1393456);
            float textScale = RenderConstants.f(1393488);
            for (Row row : this.rows) {
                if (row.label == null) continue;
                double[] pos = RenderMath.subtract(RenderMath.lerp(row.previous, row.position, (double)e.timerRenderPartialTicks), new double[]{e.cameraX, e.cameraY, e.cameraZ});
                int width = row.label.length() * 6;
                p.push().translate((float)pos[0], (float)(pos[1] + offset), (float)pos[2]).rotate(yaw, 0.0f, one, 0.0f).rotate(pitch, one, 0.0f, 0.0f).scale(textScale, textScale, textScale).text(row.label, (float)((double)(-width) * RenderConstants.d(1393496)), -4.0f, -1, true, RenderAccess.textHeight(c)).pop();
            }
        }
        return p;
    }

    public List<Row> rows() {
        return Collections.unmodifiableList(this.rows);
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.rows.clear();
    }

    public strictfp static final class Row {
        public final double[] previous;
        public final double[] position;
        public final ColorSetting.Value color;
        public final int id;
        public int quantity;
        public String label;

        public Row(double[] previous, double[] position, ColorSetting.Value color, int id, int quantity) {
            this.previous = (double[])previous.clone();
            this.position = (double[])position.clone();
            this.color = color;
            this.id = id;
            this.quantity = quantity;
        }
    }
}
