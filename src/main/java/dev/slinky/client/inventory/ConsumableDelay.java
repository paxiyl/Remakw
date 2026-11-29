package dev.slinky.client.inventory;

import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.client.rotation.RotationMath;

public strictfp final class ConsumableDelay {
    private final RecoveredRandom.Smooth first = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Smooth gate = new RecoveredRandom.Smooth();

    public float switching(float base, double now, RecoveredRandom random) {
        float result = RotationMath.max(0.0f, base - this.first.sample(0.0f, 0.5f, 5.0, now, random));
        if (this.gate.gate(0.01f, 0.03f, 30.0, now, random)) {
            result += random.interval(0.5f, 1.0f);
        }
        return result;
    }

    public float soup(float base, float scale, double now, RecoveredRandom random) {
        float a = this.first.sample(0.0f, 0.5f, 60.0, now, random);
        float b = this.first.sample(0.0f, 0.5f, 5.0, now, random);
        float sum = b + a;
        if (this.gate.gate(0.03f, 0.06f, 60.0, now, random)) {
            sum += random.interval(0.5f, 2.5f);
        }
        return sum * scale + base;
    }
}

