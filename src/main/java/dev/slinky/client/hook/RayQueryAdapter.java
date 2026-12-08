package dev.slinky.client.hook;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.impl.GhostHandModule;
import dev.slinky.module.impl.PiercingModule;
import net.minecraft.client.Minecraft;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.item.EntityItemFrame;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;

public strictfp final class RayQueryAdapter {
    private RayQueryAdapter() {
    }

    public static boolean update(ModuleManager modules, SemanticEvent query) {
        if (modules != null && query.queryOverride && modules.context().ready()) {
            ClientContext context = modules.context();
            Minecraft mc = context.minecraft();
            Entity viewer = mc.func_175606_aa();
            if (viewer != context.player()) {
                return false;
            }
            PiercingModule piercing = (PiercingModule)modules.find("piercing");
            GhostHandModule ghost = (GhostHandModule)modules.find("ghosthand");
            boolean throughBlocks = piercing != null && piercing.pierceBlocks(context);
            double entityDistance = query.distance;
            double rayLength = entityDistance + 1.5;
            MovingObjectPosition block = viewer.func_174822_a(rayLength, 1.0f);
            Vec3 origin = viewer.func_174824_e(1.0f);
            if (!throughBlocks && block != null) {
                rayLength = origin.func_72438_d(block.field_72307_f);
            }
            Vec3 direction = RayQueryAdapter.direction(viewer.field_70177_z, viewer.field_70125_A);
            Vec3 end = origin.func_72441_c(direction.field_72450_a * rayLength, direction.field_72448_b * rayLength, direction.field_72449_c * rayLength);
            Entity selected = null;
            Vec3 selectedPoint = null;
            double selectedDistance = entityDistance;
            boolean insideSeen = false;
            boolean allSelectedAllowThrough = block != null && block.field_72313_a == MovingObjectPosition.MovingObjectType.BLOCK;
            for (Object item : context.world().field_72996_f) {
                Entity candidate = (Entity)item;
                if (candidate == viewer || !candidate.func_70067_L()) continue;
                AxisAlignedBB bounds = candidate.func_174813_aQ().func_72314_b(query.expand, query.expand, query.expand);
                MovingObjectPosition hit = bounds.func_72327_a(origin, end);
                if (bounds.func_72318_a(origin)) {
                    insideSeen = true;
                    if (!(selectedDistance < 0.0)) {
                        int rank;
                        int n = rank = selected != null && piercing != null ? piercing.rank(context, selected, candidate, true) : 2;
                        if (rank != 1) {
                            selected = candidate;
                            selectedPoint = hit == null ? origin : hit.field_72307_f;
                            selectedDistance = 0.0;
                        }
                    }
                } else {
                    int rank;
                    if (hit == null) continue;
                    double distance = origin.func_72438_d(hit.field_72307_f);
                    int n = rank = piercing == null ? 2 : piercing.rank(context, selected, candidate, insideSeen);
                    if (RayQueryAdapter.choose(rank, entityDistance, selectedDistance, distance)) {
                        selected = candidate;
                        selectedPoint = hit.field_72307_f;
                        selectedDistance = distance;
                    }
                }
                allSelectedAllowThrough = allSelectedAllowThrough && ghost != null && ghost.canInteractThrough(context, selected);
            }
            mc.field_147125_j = null;
            mc.field_71476_x = block;
            if (allSelectedAllowThrough) {
                return true;
            }
            if (selected != null && (block == null || !(selectedDistance > rayLength) || throughBlocks)) {
                AxisAlignedBB original = selected.func_174813_aQ().func_72314_b((double)0.1f, (double)0.1f, (double)0.1f);
                Vec3 point = new Vec3(RayQueryAdapter.clamp(selectedPoint.field_72450_a, original.field_72340_a, original.field_72336_d), RayQueryAdapter.clamp(selectedPoint.field_72448_b, original.field_72338_b, original.field_72337_e), RayQueryAdapter.clamp(selectedPoint.field_72449_c, original.field_72339_c, original.field_72334_f));
                mc.field_71476_x = new MovingObjectPosition(selected, point);
                if (selected instanceof EntityLivingBase || selected instanceof EntityItemFrame) {
                    mc.field_147125_j = selected;
                }
            }
            return true;
        }
        return false;
    }

    public static boolean choose(int rank, double reach, double previous, double candidate) {
        return rank == 2 ? previous == 0.0 || previous > candidate : rank == 0 && reach > candidate;
    }

    private static double clamp(double value, double low, double high) {
        return value < low ? low : (value > high ? high : value);
    }

    public static Vec3 direction(float yaw, float pitch) {
        float yawRadians = (float)((double)yaw * -Math.PI / 180.0 + -Math.PI);
        float pitchRadians = (float)((double)pitch * -Math.PI / 180.0);
        float negativeCosine = -RotationMath.cosine(pitchRadians);
        float x = RotationMath.sine(yawRadians) * negativeCosine;
        float z = negativeCosine * RotationMath.cosine(yawRadians);
        return new Vec3((double)x, (double)RotationMath.sine(pitchRadians), (double)z);
    }
}

