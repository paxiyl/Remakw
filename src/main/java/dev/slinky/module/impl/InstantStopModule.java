package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import net.minecraft.client.settings.GameSettings;

public strictfp final class InstantStopModule
extends EvidenceModule {
    private int phase;

    public InstantStopModule() {
        super("instantstop", "Instant Stop", ModuleCategory.MOVEMENT);
    }

    @Override
    public boolean listens(int type) {
        return type == 16;
    }

    public static int choose(double origin, double right, double straight, double left) {
        double minimum = RotationMath.min(right, origin);
        int index = origin > right ? -1 : 999;
        double previousMinimum = minimum;
        minimum = RotationMath.min(straight, previousMinimum);
        if (previousMinimum > straight) {
            index = 0;
        }
        if (minimum > left) {
            index = 1;
        }
        return index;
    }

    public static int stoppingDirection(double x, double z, float yaw, float speed) {
        double[] scores = new double[3];
        for (int i = 0; i < 3; ++i) {
            double[] movement = RotationMath.movement(yaw, -1.0f, i - 1, speed);
            double sumX = x + movement[0];
            double sumZ = movement[1] + z;
            scores[i] = sumX * sumX + sumZ * sumZ;
        }
        return InstantStopModule.choose(x * x + z * z, scores[0], scores[1], scores[2]);
    }

    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        if (event.type == 16) {
            if (context.ready() && context.minecraft().field_71415_G) {
                GameSettings keys = context.minecraft().field_71474_y;
                if (this.phase == 2) {
                    this.restore(context);
                } else if (this.phase != 1) {
                    if (keys.field_74351_w.func_151470_d()) {
                        this.phase = 1;
                    }
                } else if (!keys.field_74351_w.func_151470_d() && context.player().field_70122_E) {
                    float speed = context.player().func_70689_ay();
                    if (context.player().func_70051_ag()) {
                        speed = (float)((double)speed / 1.3);
                    }
                    int direction = InstantStopModule.stoppingDirection(context.player().field_70159_w, context.player().field_70179_y, context.player().field_70177_z, speed);
                    this.phase = 0;
                    if (direction != 999) {
                        KeyState.set(keys.field_74368_y, true);
                        KeyState.set(keys.field_74370_x, direction == 1);
                        KeyState.set(keys.field_74366_z, direction == -1);
                        this.phase = 2;
                    }
                }
            } else {
                this.restore(context);
            }
        }
    }

    private void restore(ClientContext context) {
        if (this.phase == 2) {
            GameSettings keys = context.minecraft().field_71474_y;
            KeyState.restore(keys.field_74368_y);
            KeyState.restore(keys.field_74370_x);
            KeyState.restore(keys.field_74366_z);
        }
        this.phase = 0;
    }

    @Override
    protected void onDisable(ClientContext context) {
        this.restore(context);
    }

    @Override
    public void onWorldUnload(ClientContext context) {
        this.restore(context);
    }
}

