package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.impl.WeaponsModule;

public strictfp final class FastAccelModule
extends EvidenceModule {
    private final WeaponsModule weapons;

    public FastAccelModule(WeaponsModule weapons) {
        super("fastaccel", "Fast Accel", ModuleCategory.MOVEMENT);
        this.weapons = weapons;
    }

    public static double limit(float sideways, float forward, float factor, boolean sprintJump) {
        float length = RecoveredMath.floatDistance(sideways, forward);
        float denominator = !Float.isNaN(length) && !(length >= 1.0f) ? 1.0f : length;
        float scale = factor / denominator;
        float x = sideways * scale;
        float z = scale * forward;
        double step = RecoveredMath.floatDistance(x, z);
        double limit = 0.0 + step;
        for (int i = 0; i < 19; ++i) {
            limit = limit * 0.546 + step;
        }
        if (sprintJump) {
            limit += 0.2;
        }
        return limit;
    }

    @Override
    public boolean listens(int type) {
        return type == 22;
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        double limit;
        double speed;
        if (!(!context.ready() || event.forward == 0.0f && event.sideways == 0.0f || this.flag("require_weapon") && !this.weapons.isAllowed(context.player().func_70694_bm(), context.player().field_71071_by.field_70461_c) || this.flag("require_not_damaged") && context.player().field_70737_aN > 0 || (speed = RotationMath.hypot(context.player().field_70159_w, context.player().field_70179_y)) == 0.0 || !context.player().field_70122_E || speed > (limit = FastAccelModule.limit(event.sideways, event.forward, event.factor, event.jump && context.player().func_70051_ag())))) {
            double accelerated = speed + (limit - speed) * (double)this.number("acceleration");
            context.player().field_70159_w = context.player().field_70159_w / speed * accelerated;
            context.player().field_70179_y = context.player().field_70179_y / speed * accelerated;
        }
    }
}

