package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.MinecraftFields;
import dev.slinky.client.RelationshipService;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.client.packet.TimingAccess;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.client.rotation.RotationService;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.impl.TimerRangeModule;
import dev.slinky.module.impl.WeaponsModule;
import net.minecraft.client.entity.EntityOtherPlayerMP;
import net.minecraft.client.settings.KeyBinding;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.util.MovingObjectPosition;

public strictfp final class KnockbackDisplaceModule
extends EvidenceModule {
    private final WeaponsModule weapons;
    private final ModuleManager modules;
    private boolean packetPending;
    private boolean active;
    private boolean wasActive;
    private boolean inputSeen;
    private int inputTicks;
    private int activationTicks;
    private int movementDirection;
    private float retainedYaw;
    private float retainedPitch;

    public KnockbackDisplaceModule(WeaponsModule weapons, ModuleManager modules) {
        super("knockbackdisplace", "Knockback Displace", ModuleCategory.COMBAT);
        this.weapons = weapons;
        this.modules = modules;
    }

    @Override
    public boolean listens(int t) {
        return t == 3 || t == 13 || t == 14 || t == 15 || t == 18;
    }

    public static int direction(int mode, int movement, boolean random) {
        switch (mode) {
            case 0: {
                return -1;
            }
            case 1: {
                return 1;
            }
            case 2: {
                return (random ? 1 : 0) - 1 | 1;
            }
            case 3: {
                return movement;
            }
            case 4: {
                return -movement;
            }
        }
        throw new IllegalArgumentException("direction");
    }

    @Override
    public synchronized void onEvent(ClientContext c, SemanticEvent e) {
        MovingObjectPosition hit;
        if (e.type == 3) {
            if (this.packetPending) {
                e.dispatchMode = 1;
            }
        } else if (e.type == 13) {
            if (this.active || this.wasActive) {
                e.remapMovement = false;
            }
        } else if (e.type == 15) {
            if (e.active && Integer.compareUnsigned(this.inputTicks, 10) >= 0 && this.inputSeen) {
                this.inputTicks = 0;
            }
        } else if (e.type == 18) {
            this.update(c);
        } else if (this.active) {
            e.cancelled = true;
        } else if (e.active && c.ready() && (hit = c.minecraft().field_71476_x) != null && hit.field_72313_a == MovingObjectPosition.MovingObjectType.ENTITY && hit.field_72308_g instanceof EntityOtherPlayerMP && RelationshipService.hostile(hit.field_72308_g)) {
            Module timer;
            this.inputSeen = true;
            if (!(this.wasActive || Integer.compareUnsigned(this.inputTicks, 9) < 0 || this.number("cooldown") > (float)Integer.toUnsignedLong(this.activationTicks) || (timer = this.modules.find("timerrange")) instanceof TimerRangeModule && ((TimerRangeModule)timer).frozenOrAdvancing() || this.flag("require_no_kb") && e.reducing || this.flag("require_weapon") && !this.weapons.isWeapon((EntityPlayer)c.player()))) {
                boolean enchant;
                boolean bl = enchant = (this.weapons.classificationFlags((EntityPlayer)c.player()) & 2) != 0;
                if (enchant || !this.flag("require_kb_enchant") && c.player().func_70051_ag()) {
                    int mode = this.choice("direction");
                    this.retainedYaw = c.player().field_70177_z;
                    this.retainedPitch = c.player().field_70125_A;
                    float targetYaw = (float)TimingAccess.serverYaw(hit.field_72308_g);
                    int sign = KnockbackDisplaceModule.direction(mode, this.movementDirection, mode == 2 && RecoveredRandom.SHARED.chance(0.5f));
                    if ((!this.flag("require_facing_away") || 100.0f > RotationMath.abs(RotationMath.wrap(targetYaw - this.retainedYaw))) && sign != 0 && RotationService.claim(200)) {
                        RotationService.retain(c, false, this.retainedYaw, this.retainedPitch);
                        this.active = true;
                        boolean positive = RecoveredRandom.SHARED.chance(0.5f);
                        float yaw = (this.number("angle") - RecoveredRandom.SHARED.interval(0.0f, 10.0f)) * (float)sign;
                        float pitch = RecoveredRandom.SHARED.interval(10.0f, 20.0f);
                        if (!positive) {
                            pitch = Float.intBitsToFloat(Float.floatToRawIntBits(pitch) ^ Integer.MIN_VALUE);
                        }
                        RotationService.add(yaw, pitch);
                        RotationService.applyPending(c);
                        if (this.flag("hide_rotation")) {
                            this.packetPending = true;
                        }
                        e.cancelled = true;
                        this.activationTicks = 0;
                    }
                }
            }
        }
    }

    private void update(ClientContext c) {
        ++this.inputTicks;
        ++this.activationTicks;
        this.wasActive = this.active;
        this.inputSeen = false;
        if (!c.inputReady()) {
            this.active = false;
        } else {
            float movement = c.player().field_70702_br;
            int sign = (movement > 0.0f ? 1 : 0) - (movement < 0.0f ? 1 : 0);
            if (!this.flag("use_last_strafe") || sign != 0) {
                this.movementDirection = sign;
            }
            if (this.active) {
                if (RotationService.claim(200)) {
                    float yaw = this.retainedYaw - (c.player().field_70177_z + RotationService.pendingYaw());
                    float pitch = this.retainedPitch - (c.player().field_70125_A + RotationService.pendingPitch());
                    RotationService.add(yaw, pitch);
                    RotationService.applyPending(c);
                    MinecraftFields.setLeftClickCounter(c.minecraft(), 0);
                    KeyBinding.func_74507_a((int)c.minecraft().field_71474_y.field_74312_F.func_151463_i());
                }
                this.active = false;
            }
        }
        this.packetPending = this.wasActive && this.flag("hide_rotation");
    }

    @Override
    public synchronized void onWorldUnload(ClientContext c) {
        this.clear();
    }

    private void clear() {
        this.inputSeen = false;
        this.wasActive = false;
        this.active = false;
        this.packetPending = false;
        this.movementDirection = 0;
        this.activationTicks = 0;
        this.inputTicks = 0;
        this.retainedPitch = 0.0f;
        this.retainedYaw = 0.0f;
    }

    @Override
    public String statusText() {
        return !this.findSetting("angle").isConfigured() ? null : StatusText.number(this.getName(), this.number("angle"));
    }
}

