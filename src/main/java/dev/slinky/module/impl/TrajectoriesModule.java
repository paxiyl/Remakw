package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.render.DrawPlan;
import dev.slinky.client.render.RenderAccess;
import dev.slinky.client.render.RenderConstants;
import dev.slinky.client.render.RenderMath;
import dev.slinky.client.render.TrajectoryPrediction;
import dev.slinky.client.rotation.RotationService;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import net.minecraft.entity.Entity;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.BlockPos;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;

public strictfp final class TrajectoriesModule
extends EvidenceModule {
    private float previousSpeed;
    private float speed;
    private float gravity;
    private TrajectoryPrediction.Result prediction;
    private final List<TrajectoryPrediction.Candidate> candidates = new ArrayList<TrajectoryPrediction.Candidate>();

    public TrajectoriesModule() {
        super("trajectories", "Trajectories", ModuleCategory.RENDER);
    }

    @Override
    public boolean listens(int t) {
        return t == 5 || t == 6 || t == 18;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == 5) {
            if (e.module == this && !e.enabled) {
                this.candidates.clear();
            }
        } else if (e.type == 18) {
            this.update(c);
        } else if (c.ready() && this.prediction != null) {
            RenderAccess.submit(e, this.plan(c, e));
        }
    }

    private TrajectoryPrediction.Launch launch(ClientContext c, double[] position, float partial) {
        return TrajectoryPrediction.launch(position, c.player().field_70177_z, c.player().field_70125_A, partial, this.previousSpeed, this.speed, false, c.player().func_70093_af());
    }

    private void update(ClientContext c) {
        ItemStack held;
        this.prediction = null;
        if (!RotationService.storedRotationValid() && c.inputReady() && c.minecraft().field_71474_y.field_74320_O == 0 && (held = c.player().func_70694_bm()) != null) {
            boolean pearl;
            int id = Item.func_150891_b((Item)held.func_77973_b());
            boolean bl = pearl = id == 368;
            if (pearl ? !this.flag("render_pearls") : (id != 332 && id != 344 ? id != 261 : !this.flag("render_throwables"))) {
                return;
            }
            if (id != 261) {
                this.speed = 1.5f;
                this.previousSpeed = 1.5f;
                this.gravity = Float.intBitsToFloat(1022739087);
            } else {
                if (!this.flag("render_bow")) {
                    return;
                }
                this.gravity = Float.intBitsToFloat(1028443341);
                if (c.player().func_71039_bw()) {
                    int ticks = c.player().func_71052_bv();
                    float charge = TrajectoryPrediction.charge(72000 - ticks);
                    double threshold = RenderConstants.d(1396240);
                    if (threshold > (double)charge) {
                        this.speed = 0.0f;
                        return;
                    }
                    this.speed = TrajectoryPrediction.speed(charge);
                    if (this.speed == 0.0f) {
                        return;
                    }
                    charge = TrajectoryPrediction.charge(71999 - ticks);
                    this.previousSpeed = threshold > (double)charge ? 0.0f : TrajectoryPrediction.speed(charge);
                } else {
                    if (!this.flag("render_uncharged_bow")) {
                        return;
                    }
                    this.speed = 3.0f;
                    this.previousSpeed = 3.0f;
                }
            }
            TrajectoryPrediction.Launch launch = this.launch(c, RenderAccess.position((Entity)c.player()), 0.0f);
            double[] broad = TrajectoryPrediction.broad(launch);
            this.candidates.clear();
            double margin = RenderConstants.d(1396280);
            for (Entity entity : c.world().field_72996_f) {
                if (entity == c.player() || !entity.func_70067_L()) continue;
                AxisAlignedBB b = entity.func_174813_aQ();
                double[] box = new double[]{b.field_72340_a - margin, b.field_72338_b - margin, b.field_72339_c - margin, b.field_72336_d + margin, b.field_72337_e + margin, margin + b.field_72334_f};
                if (!TrajectoryPrediction.intersects(box, broad)) continue;
                this.candidates.add(new TrajectoryPrediction.Candidate(box, RenderMath.subtract(RenderAccess.position(entity), RenderAccess.previous(entity))));
            }
            this.prediction = TrajectoryPrediction.predict(launch, this.candidates, (from, to) -> {
                MovingObjectPosition hit = c.world().func_147447_a(new Vec3(from[0], from[1], from[2]), new Vec3(to[0], to[1], to[2]), false, true, false);
                if (hit == null) {
                    return null;
                }
                BlockPos block = hit.func_178782_a();
                return new TrajectoryPrediction.BlockHit(new double[]{hit.field_72307_f.field_72450_a, hit.field_72307_f.field_72448_b, hit.field_72307_f.field_72449_c}, new double[]{block.func_177958_n(), block.func_177956_o(), block.func_177952_p()});
            }, this.gravity, pearl);
        }
    }

    public DrawPlan plan(ClientContext c, SemanticEvent e) {
        DrawPlan p = new DrawPlan().lineWidth(this.number("line_width")).color(this.color(this.prediction.hitColor ? "color_hit" : "color_miss"), 1.0f);
        double[] camera = new double[]{e.cameraX, e.cameraY, e.cameraZ};
        TrajectoryPrediction.Launch launch = this.launch(c, RenderMath.lerp(RenderAccess.previous((Entity)c.player()), RenderAccess.position((Entity)c.player()), (double)e.timerRenderPartialTicks), e.timerRenderPartialTicks);
        p.vertices(3, 3, TrajectoryPrediction.renderPoints(launch, this.prediction.steps, this.gravity, camera));
        if (this.prediction.marker) {
            double[] low = Arrays.copyOfRange(this.prediction.box, 0, 3);
            double[] high = Arrays.copyOfRange(this.prediction.box, 3, 6);
            double[] center = RenderMath.lerp(low, high, RenderConstants.d(1396216));
            double[] half = RenderMath.subtract(high, center);
            double[] motion = RenderMath.scale(this.prediction.motion, RenderConstants.d(1396224) - (double)e.timerRenderPartialTicks);
            double[] translation = RenderMath.subtract(RenderMath.subtract(center, camera), motion);
            p.push().translate((float)translation[0], (float)translation[1], (float)translation[2]).scale((float)half[0], (float)half[1], (float)half[2]).graphics(169008).pop();
        }
        return p;
    }

    public TrajectoryPrediction.Result prediction() {
        return this.prediction;
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.candidates.clear();
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.candidates.clear();
        this.prediction = null;
    }
}

