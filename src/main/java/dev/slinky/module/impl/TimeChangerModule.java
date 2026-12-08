package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.SemanticEvent;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import net.minecraft.client.multiplayer.WorldClient;
import net.minecraft.world.World;

/**
 * Client-side visual time/weather override (Render).
 * Does not send packets; only adjusts local render-facing state.
 */
public final class TimeChangerModule
extends EvidenceModule {
    private static final long DAY_LENGTH = 24000L;
    private double fakeTime = 6000.0;

    public TimeChangerModule() {
        super("timechanger", "Time Changer", ModuleCategory.RENDER);
    }

    @Override
    public boolean listens(int type) {
        return type == 0 || type == 6 || type == 26;
    }

    private long targetTicks() {
        // 0 Off, 1 Day, 2 Sunset, 3 Night, 4 Midnight
        switch (this.choice("time_mode")) {
            case 1: return 1000L;
            case 2: return 12000L;
            case 3: return 14000L;
            case 4: return 18000L;
            default: return -1L;
        }
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == 26) {
            this.fakeTime = 6000.0;
            return;
        }
        if (!c.ready() || c.world() == null) {
            return;
        }
        WorldClient world = c.world();
        if (e.type == 0) {
            long target = this.targetTicks();
            if (target >= 0L) {
                double diff = ((target - this.fakeTime) % (double)DAY_LENGTH + (double)DAY_LENGTH) % (double)DAY_LENGTH;
                if (diff > (double)DAY_LENGTH / 2.0) {
                    diff -= (double)DAY_LENGTH;
                }
                this.fakeTime += diff * 0.05;
                this.fakeTime = (this.fakeTime % (double)DAY_LENGTH + (double)DAY_LENGTH) % (double)DAY_LENGTH;
                // Client-only world time for sky/lighting between server resyncs
                world.func_72877_b((long)this.fakeTime);
            }
            // Weather strengths are local render fields on World
            switch (this.choice("weather_mode")) {
                case 1: // Clear
                    setWeather(world, 0.0f, 0.0f);
                    break;
                case 2: // Rainy
                    setWeather(world, 1.0f, 0.0f);
                    break;
                case 3: // Stormy
                    setWeather(world, 1.0f, 1.0f);
                    break;
                default:
                    break;
            }
        }
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.fakeTime = 6000.0;
    }

    private static void setWeather(net.minecraft.world.World world, float rain, float thunder) {
        try {
            java.lang.reflect.Field r = net.minecraft.world.World.class.getDeclaredField("field_73004_o");
            java.lang.reflect.Field th = net.minecraft.world.World.class.getDeclaredField("field_73017_q");
            r.setAccessible(true); th.setAccessible(true);
            r.setFloat(world, rain); th.setFloat(world, thunder);
        } catch (Throwable ignored) {}
    }
}
