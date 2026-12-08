package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.impl.WeaponsModule;

public strictfp final class StrafeModule
extends EvidenceModule {
    private final WeaponsModule weapons;
    private boolean sampledSprint;

    public StrafeModule(WeaponsModule weapons) {
        super("strafe", "Strafe", ModuleCategory.MOVEMENT);
        this.weapons = weapons;
    }

    @Override
    public boolean listens(int type) {
        return type == 21 || type == 22;
    }

    public static double[] redirect(double x, double z, float yaw, float forward, float sideways, float amount, boolean boost) {
        double turn;
        double speed = RotationMath.hypot(x, z);
        if (boost) {
            speed += 0.2;
        }
        double d = turn = sideways < 0.0f ? -1.0 : 0.0;
        if (sideways > 0.0f) {
            turn = 1.0;
        }
        double heading = yaw;
        if (forward > 0.0f) {
            turn *= -45.0;
        } else if (forward < 0.0f) {
            heading += 180.0;
            turn *= 45.0;
        } else {
            turn *= -90.0;
        }
        float radians = (float)((turn + heading) * Math.PI / 180.0);
        float sine = Float.intBitsToFloat(Float.floatToRawIntBits(RotationMath.sine(radians)) ^ Integer.MIN_VALUE);
        double nextX = x + ((double)sine * speed - x) * (double)amount;
        double nextZ = z + ((double)RotationMath.cosine(radians) * speed - z) * (double)amount;
        return new double[]{nextX, nextZ};
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        if (context.ready()) {
            boolean ground;
            float amount;
            if (event.type == 21) {
                this.sampledSprint = context.player().func_70051_ag();
            } else if (!(event.type != 22 || event.forward == 0.0f && event.sideways == 0.0f || this.flag("require_weapon") && !this.weapons.isAllowed(context.player().func_70694_bm(), context.player().field_71071_by.field_70461_c) || (float)context.player().field_70737_aN > this.number("max_hurt_time") || (amount = this.number(!(ground = context.player().field_70122_E) ? "strength_air" : (event.jump ? "strength_jump" : "strength_ground"))) == 0.0f)) {
                boolean var10006 = ground && event.jump && !this.sampledSprint;
                double[] motion = StrafeModule.redirect(context.player().field_70159_w, context.player().field_70179_y, context.player().field_70177_z, event.forward, event.sideways, amount, var10006);
                context.player().field_70159_w = motion[0];
                context.player().field_70179_y = motion[1];
            }
        }
    }

    @Override
    public void onWorldUnload(ClientContext context) {
        this.sampledSprint = false;
    }
}

