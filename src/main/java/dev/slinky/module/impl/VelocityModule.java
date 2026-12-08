package dev.slinky.module.impl;

import dev.slinky.client.AttackInput;
import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.client.packet.TimingAccess;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.impl.WeaponsModule;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.network.play.server.S08PacketPlayerPosLook;
import net.minecraft.network.play.server.S12PacketEntityVelocity;
import net.minecraft.network.play.server.S27PacketExplosion;
import net.minecraft.potion.Potion;

public strictfp final class VelocityModule
extends EvidenceModule {
    private final WeaponsModule weapons;
    private final RecoveredRandom.Smooth probability = new RecoveredRandom.Smooth();
    private boolean resetPending;
    private boolean knockbackPending;
    private boolean storedPending;
    private boolean attackApplied;
    private boolean jumpOwned;
    private int entityId;
    private int countdown;
    private double storedX;
    private double storedY;
    private double storedZ;
    private double inputX;
    private double inputY;
    private double inputZ;

    public VelocityModule(WeaponsModule weapons) {
        super("velocity", "Velocity", ModuleCategory.COMBAT);
        this.weapons = weapons;
    }

    @Override
    public boolean listens(int t) {
        return t == 0 || t == 2 || t == 14 || t == 15 || t == 17 || t == 18;
    }

    private boolean eligible(ClientContext c) {
        return !(this.flag("require_forward") && 0.0f >= c.player().field_70701_bs || this.flag("require_mouse") && !AttackInput.pressed(c) || this.flag("require_weapon") && !this.weapons.isWeapon((EntityPlayer)c.player()) || this.flag("require_target") && !TimingAccess.facingPlayer(c));
    }

    private boolean chance(float percent) {
        if (percent > 99.0f) {
            return true;
        }
        double fraction = (float)((double)percent * 0.01);
        return this.probability.gate((float)(-0.05 + fraction), (float)(fraction + 0.05), 60.0, RecoveredRandom.now(), RecoveredRandom.SHARED);
    }

    @Override
    public synchronized void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == 2) {
            if (e.dispatchMode == 0) {
                if (e.packet instanceof S12PacketEntityVelocity) {
                    if (((S12PacketEntityVelocity)e.packet).func_149412_c() == this.entityId) {
                        this.knockbackPending = true;
                    }
                } else if (e.packet instanceof S27PacketExplosion) {
                    float z;
                    S27PacketExplosion p = (S27PacketExplosion)e.packet;
                    float x = p.func_149149_c();
                    this.knockbackPending = (double)(x * x + (z = p.func_149147_e()) * z) > 0.05;
                } else if (e.packet instanceof S08PacketPlayerPosLook) {
                    this.resetPending = true;
                }
            }
        } else if (c.player() != null) {
            if (e.type == 14) {
                if (e.active) {
                    this.inputX = c.player().field_70159_w;
                    this.inputY = c.player().field_70181_x;
                    this.inputZ = c.player().field_70179_y;
                }
            } else if (e.type == 15) {
                if (!(this.choice("mode") != 2 || this.attackApplied && !this.flag("reduce_multiple_per_tick") || !e.active || !e.reducing || this.flag("require_forward") && 0.0f >= c.player().field_70701_bs || this.flag("require_weapon") && !this.weapons.isWeapon((EntityPlayer)c.player()) || c.player().field_70173_aa != c.player().func_142013_aG())) {
                    this.inputX *= 0.6;
                    this.inputZ = 0.6 * this.inputZ;
                    c.player().field_70159_w = this.inputX;
                    c.player().field_70181_x = this.inputY;
                    c.player().field_70179_y = this.inputZ;
                    this.attackApplied = true;
                }
            } else if (e.type == 17) {
                this.storedX = c.player().field_70159_w;
                this.storedY = c.player().field_70181_x;
                this.storedZ = c.player().field_70179_y;
                this.storedPending = true;
            } else if (e.type == 0) {
                if (this.choice("mode") == 3 && c.inputReady()) {
                    if (this.resetPending) {
                        this.resetPending = false;
                    } else if (this.storedPending && this.eligible(c) && this.chance(this.number("ignore_chance"))) {
                        c.player().field_70159_w = this.storedX;
                        c.player().field_70179_y = this.storedZ;
                        if (this.choice("ignore_vertical") == 2 || this.choice("ignore_vertical") == 1 && !c.player().field_70122_E) {
                            c.player().field_70181_x = this.storedY;
                        }
                        this.storedPending = false;
                    }
                }
            } else {
                this.attackApplied = false;
                int mode = this.choice("mode");
                if (mode != 2 && c.inputReady()) {
                    this.entityId = c.player().func_145782_y();
                    if (mode == 1) {
                        if (this.jumpOwned) {
                            KeyState.restore(c.minecraft().field_71474_y.field_74314_A);
                            this.jumpOwned = false;
                        } else if (this.eligible(c) && this.chance(this.number("jump_chance")) && (!this.flag("require_sprinting_jump") || c.player().func_70051_ag()) && c.player().field_70122_E && !(0.0 >= c.player().field_70181_x) && !c.player().func_70644_a(Potion.field_76430_j) && !c.minecraft().field_71474_y.field_74314_A.func_151470_d()) {
                            KeyState.set(c.minecraft().field_71474_y.field_74314_A, true);
                            this.jumpOwned = true;
                        }
                    } else if (mode == 0) {
                        if (this.countdown > 0) {
                            if (--this.countdown == 0) {
                                this.scale(c);
                            }
                        } else if (this.knockbackPending) {
                            double z;
                            double x;
                            double length;
                            this.knockbackPending = false;
                            if (this.eligible(c) && this.chance(this.number("reduce_chance")) && (length = RotationMath.hypot(x = c.player().field_70159_w, z = c.player().field_70179_y)) != 0.0) {
                                float angle = (float)((double)c.player().field_70177_z * -Math.PI / 180.0 + -Math.PI);
                                double projection = ((double)RotationMath.sine(angle) * x + (double)RotationMath.cosine(angle) * z) / length;
                                if ((double)this.number("fov") >= StrictMath.acos(Math.max(-1.0, Math.min(1.0, projection)))) {
                                    this.countdown = RecoveredMath.truncateInt(this.number("reduce_delay"));
                                    if (this.countdown <= 0 || --this.countdown == 0) {
                                        this.scale(c);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    private void scale(ClientContext c) {
        double factor = this.number("reduce_amount");
        c.player().field_70159_w *= factor;
        c.player().field_70179_y = factor * c.player().field_70179_y;
    }

    @Override
    protected synchronized void onEnable(ClientContext c) {
        this.storedPending = false;
    }

    @Override
    protected synchronized void onDisable(ClientContext c) {
        this.storedPending = false;
        if (this.jumpOwned) {
            KeyState.restore(c.minecraft().field_71474_y.field_74314_A);
            this.jumpOwned = false;
        }
    }

    @Override
    public synchronized void onWorldUnload(ClientContext c) {
        this.reset(c);
    }

    private void reset(ClientContext c) {
        if (this.jumpOwned) {
            KeyState.restore(c.minecraft().field_71474_y.field_74314_A);
        }
        this.attackApplied = false;
        this.storedPending = false;
        this.knockbackPending = false;
        this.resetPending = false;
        this.jumpOwned = false;
        this.entityId = 0;
        this.countdown = 0;
        this.inputZ = 0.0;
        this.inputY = 0.0;
        this.inputX = 0.0;
        this.storedZ = 0.0;
        this.storedY = 0.0;
        this.storedX = 0.0;
    }

    @Override
    public String statusText() {
        if (!this.findSetting("mode").isConfigured()) {
            return null;
        }
        int index = this.choice("mode");
        if (index != 0) {
            return StatusText.label(this.getName(), index);
        }
        if (!this.findSetting("reduce_amount").isConfigured()) {
            return null;
        }
        float percent = this.number("reduce_amount") * 100.0f;
        return StatusText.number(this.getName(), 1, percent);
    }
}

