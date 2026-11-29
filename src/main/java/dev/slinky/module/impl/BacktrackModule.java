package dev.slinky.module.impl;

import dev.slinky.client.AttackInput;
import dev.slinky.client.ClientContext;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.client.hook.GameHooks;
import dev.slinky.client.packet.PacketAccess;
import dev.slinky.client.packet.PredictionGeometry;
import dev.slinky.client.packet.RemoteBoxRenderer;
import dev.slinky.client.packet.TimingAccess;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.impl.WeaponsModule;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.network.play.server.S06PacketUpdateHealth;
import net.minecraft.network.play.server.S08PacketPlayerPosLook;
import net.minecraft.network.play.server.S12PacketEntityVelocity;
import net.minecraft.network.play.server.S14PacketEntity;
import net.minecraft.network.play.server.S18PacketEntityTeleport;
import net.minecraft.network.play.server.S19PacketEntityStatus;
import net.minecraft.network.play.server.S29PacketSoundEffect;
import net.minecraft.util.Vec3;

public strictfp final class BacktrackModule
extends EvidenceModule {
    private final WeaponsModule weapons;
    private boolean active;
    private boolean disableOnHit;
    private boolean absolute;
    private boolean hasYaw;
    private boolean render;
    private int targetId;
    private int selfId;
    private int cooldown;
    private int delayedSequence;
    private int releasedSequence;
    private int teleportSequence;
    private int interpolation;
    private long delay;
    private Vec3 offset = BacktrackModule.zero();
    private Vec3 previous = BacktrackModule.zero();
    private Vec3 current = BacktrackModule.zero();
    private Vec3 desired = BacktrackModule.zero();
    private float delayedYaw;
    private float previousYaw;
    private float currentYaw;
    private float desiredYaw;

    public BacktrackModule(WeaponsModule weapons) {
        super("backtrack", "Backtrack", ModuleCategory.COMBAT);
        this.weapons = weapons;
    }

    @Override
    public boolean listens(int t) {
        return t == 2 || t == 6 || t == 18;
    }

    @Override
    public synchronized void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == 2) {
            this.packet(e);
        } else if (e.type == 6) {
            if (this.render) {
                RemoteBoxRenderer.draw(e, this.previous, this.current, this.previousYaw, this.currentYaw, this.flag("indicator_rotate"), this.flag("indicator_filled"), this.number("indicator_line_width"), this.color("indicator_color"));
            }
        } else if (this.cooldown <= 0 || --this.cooldown == 0) {
            boolean allowed;
            EntityPlayer target = GameHooks.target();
            float low = (float)this.range((String)"target_dist").lower;
            float high = (float)this.range((String)"target_dist").upper;
            boolean bl = allowed = !(!c.inputReady() || this.flag("require_mouse_pressed") && !AttackInput.pressed(c) || this.flag("require_weapon") && !this.weapons.isWeapon((EntityPlayer)c.player()) || c.player().field_70173_aa - c.player().func_142013_aG() > 20 || target == null || (float)target.field_70737_aN > this.number("max_hurt_time") || (double)(low * low) > GameHooks.targetDistanceSquared() || GameHooks.targetDistanceSquared() > (double)(high * high));
            if (!allowed) {
                if (this.active) {
                    this.cooldown = RecoveredMath.truncateInt(this.number("cooldown"));
                }
                this.render = false;
                this.active = false;
            } else {
                Vec3 self = TimingAccess.position((Entity)c.player());
                Vec3 server = TimingAccess.server((Entity)target);
                int oldId = this.targetId;
                this.delay = RecoveredMath.truncateLong(this.number("delay"));
                this.targetId = target.func_145782_y();
                this.selfId = c.player().func_145782_y();
                this.disableOnHit = this.flag("disable_on_hit");
                if (!this.active) {
                    if (!(0.01 < RotationMath.distance(self, server) - RotationMath.distance(self, TimingAccess.position((Entity)target)))) {
                        this.render = false;
                    } else {
                        this.active = true;
                        this.offset = BacktrackModule.zero();
                        this.hasYaw = false;
                        this.absolute = false;
                        this.current = this.desired = TimingAccess.position((Entity)target);
                        this.previous = this.desired;
                        this.currentYaw = this.desiredYaw = target.field_70177_z;
                        this.previousYaw = this.desiredYaw;
                        this.render = this.flag("render_remote_pos");
                    }
                } else {
                    Vec3 candidate;
                    Vec3 vec3 = candidate = this.absolute ? this.offset : this.offset.func_178787_e(server);
                    if (!(-0.05 > BacktrackModule.metric(self, server, candidate)) && oldId == this.targetId) {
                        this.updatePosition(candidate, this.hasYaw ? this.delayedYaw : target.field_70177_z);
                    } else {
                        this.offset = BacktrackModule.zero();
                        this.hasYaw = false;
                        this.absolute = false;
                        this.render = false;
                        this.active = false;
                        this.cooldown = RecoveredMath.truncateInt(this.number("cooldown"));
                    }
                }
            }
        }
    }

    public static double metric(Vec3 self, Vec3 server, Vec3 delayed) {
        return RotationMath.distance(self, delayed) - RotationMath.distance(self, server);
    }

    private void packet(SemanticEvent e) {
        if (this.active) {
            if (e.packet instanceof S19PacketEntityStatus) {
                if (PacketAccess.statusId((S19PacketEntityStatus)e.packet) == this.targetId) {
                    e.dispatchMode = 3;
                    return;
                }
            } else if (e.packet instanceof S06PacketUpdateHealth || e.packet instanceof S29PacketSoundEffect) {
                e.dispatchMode = 3;
                return;
            }
            if (e.packet instanceof S12PacketEntityVelocity) {
                if (this.disableOnHit && ((S12PacketEntityVelocity)e.packet).func_149412_c() == this.selfId) {
                    this.active = false;
                    return;
                }
            } else if (e.packet instanceof S08PacketPlayerPosLook) {
                this.active = false;
                return;
            }
            if (e.packetAgeMillis <= this.delay) {
                e.dispatchMode = 1;
                if (e.packetSequence > this.delayedSequence) {
                    this.delayedSequence = e.packetSequence;
                    this.publish(e, false);
                }
            } else if (e.dispatchMode == 0 && e.packetSequence > this.releasedSequence) {
                this.publish(e, true);
                this.releasedSequence = e.packetSequence;
            }
        }
    }

    private void publish(SemanticEvent e, boolean reconcile) {
        boolean relative;
        if (!(reconcile && this.teleportSequence > e.packetSequence || !(relative = e.packet instanceof S14PacketEntity) && !(e.packet instanceof S18PacketEntityTeleport))) {
            S14PacketEntity move = relative ? (S14PacketEntity)e.packet : null;
            S18PacketEntityTeleport teleport = relative ? null : (S18PacketEntityTeleport)e.packet;
            if ((relative ? PacketAccess.relativeId(move) : teleport.func_149451_c()) == this.targetId) {
                Vec3 value;
                Vec3 vec3 = value = relative ? new Vec3((double)move.func_149062_c() * 0.03125, (double)move.func_149061_d() * 0.03125, (double)move.func_149064_e() * 0.03125) : new Vec3((double)teleport.func_149449_d() * 0.03125, (double)teleport.func_149448_e() * 0.03125, (double)teleport.func_149446_f() * 0.03125);
                if (reconcile) {
                    this.offset = this.offset.func_178788_d(value);
                    if (!relative) {
                        this.absolute = false;
                    }
                } else {
                    if (relative) {
                        this.offset = this.offset.func_178787_e(value);
                        if (!move.func_149060_h()) {
                            return;
                        }
                    } else {
                        this.offset = value;
                        this.absolute = true;
                    }
                    this.delayedYaw = (float)(relative ? move.func_149066_f() : teleport.func_149450_g()) * 360.0f * 0.00390625f;
                    this.hasYaw = true;
                    if (!relative) {
                        this.teleportSequence = e.packetSequence;
                    }
                }
            }
        }
    }

    private void updatePosition(Vec3 position, float yaw) {
        if (!BacktrackModule.sameBits(this.desired, position) || yaw != this.desiredYaw) {
            this.interpolation = 3;
        }
        this.desired = position;
        this.previous = this.current;
        this.previousYaw = this.currentYaw;
        this.desiredYaw = yaw;
        if (this.interpolation < 1) {
            this.current = position;
        } else {
            double fraction = 1.0 / (double)this.interpolation;
            this.current = this.current.func_178787_e(PredictionGeometry.scale(position.func_178788_d(this.current), fraction));
            yaw = (float)((double)RotationMath.wrap(this.desiredYaw - this.currentYaw) * fraction) + this.currentYaw;
            --this.interpolation;
        }
        this.currentYaw = yaw;
    }

    private static boolean sameBits(Vec3 a, Vec3 b) {
        return Double.doubleToRawLongBits(a.field_72450_a) == Double.doubleToRawLongBits(b.field_72450_a) && Double.doubleToRawLongBits(a.field_72448_b) == Double.doubleToRawLongBits(b.field_72448_b) && Double.doubleToRawLongBits(a.field_72449_c) == Double.doubleToRawLongBits(b.field_72449_c);
    }

    private static Vec3 zero() {
        return new Vec3(0.0, 0.0, 0.0);
    }

    @Override
    public synchronized void onWorldUnload(ClientContext c) {
        this.clear();
    }

    private void clear() {
        this.render = false;
        this.hasYaw = false;
        this.absolute = false;
        this.disableOnHit = false;
        this.active = false;
        this.interpolation = 0;
        this.teleportSequence = 0;
        this.releasedSequence = 0;
        this.delayedSequence = 0;
        this.cooldown = 0;
        this.selfId = 0;
        this.targetId = 0;
        this.delay = 0L;
        this.current = this.desired = BacktrackModule.zero();
        this.previous = this.desired;
        this.offset = this.desired;
        this.desiredYaw = 0.0f;
        this.currentYaw = 0.0f;
        this.previousYaw = 0.0f;
        this.delayedYaw = 0.0f;
    }

    @Override
    public String statusText() {
        return !this.findSetting("delay").isConfigured() ? null : StatusText.number(this.getName(), this.number("delay"));
    }
}

