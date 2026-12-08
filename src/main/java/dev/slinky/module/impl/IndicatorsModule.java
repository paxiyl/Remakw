package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.numeric.DoubleTrigonometry;
import dev.slinky.client.render.DrawPlan;
import dev.slinky.client.render.RenderAccess;
import dev.slinky.client.render.RenderConstants;
import dev.slinky.client.render.RenderMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.impl.PointersModule;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import net.minecraft.entity.Entity;
import net.minecraft.entity.item.EntityEnderPearl;
import net.minecraft.entity.projectile.EntityArrow;
import net.minecraft.entity.projectile.EntityFireball;

public strictfp final class IndicatorsModule
extends EvidenceModule {
    private final List<Row> rows = new ArrayList<Row>();

    public IndicatorsModule() {
        super("indicators", "Indicators", ModuleCategory.RENDER);
    }

    @Override
    public boolean listens(int t) {
        return t == 5 || t == 7 || t == 18;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        RenderAccess.Frame frame;
        if (e.type == 5) {
            if (e.module == this && !e.enabled) {
                this.rows.clear();
            }
        } else if (e.type == 18) {
            this.update(c);
        } else if (c.ready() && (frame = RenderAccess.frame(c, e)) != null) {
            RenderAccess.submit(e, this.plan(frame, e.timerRenderPartialTicks, c.minecraft().func_175606_aa().field_70177_z, RenderAccess.now()));
        }
    }

    private void update(ClientContext c) {
        this.rows.clear();
        if (c.ready()) {
            double[] self = RenderAccess.position((Entity)c.player());
            for (Entity entity : c.world().field_72996_f) {
                int color;
                int type = entity instanceof EntityEnderPearl ? 14 : (entity instanceof EntityFireball ? 12 : (entity instanceof EntityArrow ? 10 : 0));
                if (type == 0 || !this.flag(type == 14 ? "show_pearl" : (type == 12 ? "show_fireball" : "show_arrow")) || type == 10 && RenderAccess.arrowInGround((EntityArrow)entity)) continue;
                double distance = RenderMath.distanceSquared(RenderAccess.position(entity), self);
                if (this.flag("require_coming_closer") && distance > RenderMath.distanceSquared(RenderAccess.previous(entity), self)) continue;
                distance = StrictMath.sqrt(distance);
                String label = String.format(Locale.ROOT, RenderConstants.text(1392808), distance);
                if (label.length() > 9) {
                    label = label.substring(0, 9);
                }
                int n = color = distance > RenderConstants.d(1392680) ? -256 : -65536;
                if (distance > RenderConstants.d(1392688)) {
                    color = -1;
                }
                this.rows.add(new Row(entity, type, label, (int)RenderAccess.width(c, label), color));
                if (this.rows.size() != 10) continue;
                break;
            }
        }
    }

    public DrawPlan plan(RenderAccess.Frame frame, float partial, float yaw, double clock) {
        float one = RenderConstants.f(1392612);
        double phase = clock * RenderConstants.d(1392616);
        double half = RenderConstants.d(1392624);
        float alpha = (float)(DoubleTrigonometry.sine(phase) * half + half);
        DrawPlan p = new DrawPlan().push().translate(frame.width * RenderConstants.f(1392608), frame.height * RenderConstants.f(1392608), 0.0f).lineWidth(one).enable(2848);
        for (Row r : this.rows) {
            double x = (double)RenderMath.lerp((float)r.px, (float)r.x, partial) - frame.camera[0];
            double z = (double)RenderMath.lerp((float)r.pz, (float)r.z, partial) - frame.camera[2];
            float angle = PointersModule.angle(x, z, yaw, 1392632, 1392640, 1392648);
            float size = this.number("scale");
            p.push().rotate(angle, 0.0f, 0.0f, one).translate(0.0f, Float.intBitsToFloat(Float.floatToRawIntBits(this.number("radius")) ^ RenderConstants.i(1392656)), 0.0f).scale(size, size, size).push().rotate(Float.intBitsToFloat(Float.floatToRawIntBits(angle) ^ RenderConstants.i(1392656)), 0.0f, 0.0f, one).text(r.label, (float)((double)(-r.width) * half), -5.0f, r.color, true, 9.0f).pop().translate(0.0f, RenderConstants.f(1392672), 0.0f).scale(RenderConstants.f(1392676), RenderConstants.f(1392676), RenderConstants.f(1392676));
            int type = r.type - 10;
            p.color(RenderConstants.f(1392912 + 4 * type), RenderConstants.f(1392932 + 4 * type), RenderConstants.f(1392952 + 4 * type), alpha).graphics(169280).color(0.0f, 0.0f, 0.0f, alpha).graphics(169328).pop();
        }
        return p.pop();
    }

    public List<Row> rows() {
        return Collections.unmodifiableList(this.rows);
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.rows.clear();
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.rows.clear();
    }

    public strictfp static final class Row {
        public final double x;
        public final double z;
        public final double px;
        public final double pz;
        public final int type;
        public final int color;
        public final int width;
        public final String label;

        public Row(Entity e, int type, String label, int width, int color) {
            this(e.field_70165_t, e.field_70161_v, e.field_70169_q, e.field_70166_s, type, label, width, color);
        }

        public Row(double x, double z, double px, double pz, int type, String label, int width, int color) {
            this.x = x;
            this.z = z;
            this.px = px;
            this.pz = pz;
            this.type = type;
            this.label = label;
            this.width = width;
            this.color = color;
        }
    }
}

