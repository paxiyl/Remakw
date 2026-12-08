package dev.slinky.client.hook;

import dev.slinky.client.ClientContext;
import dev.slinky.client.RelationshipService;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.impl.AimAssistModule;
import net.minecraft.client.entity.EntityOtherPlayerMP;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;

public strictfp final class TargetCombatStatus {
    private boolean valid;
    private boolean reducing;
    private EntityPlayer target;
    private double distanceSquared;

    public EntityPlayer target() {
        return this.target;
    }

    public double distanceSquared() {
        return this.distanceSquared;
    }

    public void select(ClientContext c, ModuleManager modules) {
        this.valid = false;
        if (!c.ready()) {
            this.target = null;
        } else {
            Module aim;
            EntityPlayer p;
            Vec3 eye = new Vec3(c.player().field_70165_t, c.player().field_70163_u + 1.62, c.player().field_70161_v);
            EntityPlayer chosen = null;
            MovingObjectPosition hit = c.minecraft().field_71476_x;
            if (hit != null && hit.field_72313_a == MovingObjectPosition.MovingObjectType.ENTITY && hit.field_72308_g instanceof EntityOtherPlayerMP && RelationshipService.hostile((Entity)(p = (EntityPlayer)hit.field_72308_g)) && !(0.0f >= p.func_110143_aJ())) {
                chosen = p;
            }
            if (chosen == null && (aim = modules.find("aimassist")) instanceof AimAssistModule) {
                chosen = ((AimAssistModule)aim).currentTarget();
            }
            if (chosen != null) {
                this.target = chosen;
                this.distanceSquared = TargetCombatStatus.boxDistance(eye, chosen);
            } else {
                double best = 225.0;
                for (EntityPlayer p2 : c.world().field_73010_i) {
                    double distance;
                    if (p2 == c.player() || !RelationshipService.hostile((Entity)p2) || 0.0f >= p2.func_110143_aJ() || p2.func_70608_bn() || (distance = TargetCombatStatus.boxDistance(eye, (Entity)p2)) > best) continue;
                    float[] angle = RotationMath.angles(eye, new Vec3(p2.field_70165_t, p2.field_70163_u, p2.field_70161_v));
                    float yaw = RotationMath.wrap(angle[0] - c.player().field_70177_z);
                    float pitch = angle[1] - c.player().field_70125_A;
                    float metric = yaw * yaw;
                    metric += pitch;
                    if ((metric += pitch) > 4900.0f) continue;
                    best = distance;
                    chosen = p2;
                }
                this.target = chosen;
                if (chosen != null) {
                    this.distanceSquared = best;
                }
            }
        }
    }

    private static double boxDistance(Vec3 eye, Entity entity) {
        AxisAlignedBB box = entity.func_174813_aQ().func_72314_b(0.1, 0.1, 0.1);
        double x = RotationMath.clamp(box.field_72340_a, box.field_72336_d, eye.field_72450_a) - eye.field_72450_a;
        double y = RotationMath.clamp(box.field_72338_b, box.field_72337_e, eye.field_72448_b) - eye.field_72448_b;
        double z = RotationMath.clamp(box.field_72339_c, box.field_72334_f, eye.field_72449_c) - eye.field_72449_c;
        return z * z + (x * x + y * y);
    }

    public void clear() {
        this.valid = false;
        this.target = null;
        this.distanceSquared = 0.0;
    }

    public void reset() {
        this.valid = false;
    }

    public void prepare(ClientContext context) {
        if (!this.valid) {
            MovingObjectPosition hit = context.minecraft().field_71476_x;
            if (context.ready() && hit != null && hit.field_72313_a == MovingObjectPosition.MovingObjectType.ENTITY) {
                this.sample(true, new Vec3(context.player().field_70165_t, context.player().field_70163_u + 1.62, context.player().field_70161_v), hit.field_72307_f, context.player().field_70159_w, context.player().field_70181_x, context.player().field_70179_y, context.player().field_70177_z, context.player().field_70701_bs, context.player().field_70702_br, context.player().field_70122_E ? context.player().func_70689_ay() : 0.026f);
            } else {
                this.sample(false, null, null, 0.0, 0.0, 0.0, 0.0f, 0.0f, 0.0f, 0.0f);
            }
        }
    }

    public void sample(boolean entityHit, Vec3 eye, Vec3 hit, double x, double y, double z, float yaw, float forward, float sideways, float speed) {
        if (!this.valid) {
            this.reducing = true;
            if (entityHit) {
                double[] movement = RotationMath.movement(yaw, forward, sideways, speed);
                double normalX = x + movement[0];
                double normalY = y + 0.0;
                double normalZ = movement[1] + z;
                double reducedX = x * 0.6 + movement[0];
                double reducedY = y + 0.0;
                double reducedZ = movement[1] + 0.6 * z;
                double reducedDistance = TargetCombatStatus.squared(eye.field_72450_a + reducedX, eye.field_72448_b + reducedY, reducedZ + eye.field_72449_c, hit);
                double normalDistance = TargetCombatStatus.squared(eye.field_72450_a + normalX, eye.field_72448_b + normalY, normalZ + eye.field_72449_c, hit);
                this.reducing = normalDistance > reducedDistance;
            }
            this.valid = true;
        }
    }

    private static double squared(double x, double y, double z, Vec3 hit) {
        return (z -= hit.field_72449_c) * z + ((x -= hit.field_72450_a) * x + (y -= hit.field_72448_b) * y);
    }

    public SemanticEvent event(int type, boolean use) {
        if (!this.valid && !use) {
            throw new IllegalStateException("Attack status must be prepared before dispatch");
        }
        SemanticEvent event = new SemanticEvent(type);
        event.active = !use;
        event.reducing = this.reducing;
        return event;
    }
}

