package dev.slinky.module.impl;

import dev.slinky.client.AttackInput;
import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.MinecraftFields;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.client.hook.GameHooks;
import dev.slinky.client.packet.PredictionGeometry;
import dev.slinky.client.packet.TimingAccess;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.impl.WeaponsModule;
import net.minecraft.client.Minecraft;
import net.minecraft.client.settings.GameSettings;
import net.minecraft.client.settings.KeyBinding;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Timer;
import net.minecraft.util.Vec3;
import net.minecraft.world.World;

public strictfp final class TimerRangeModule
extends EvidenceModule {
    private final WeaponsModule weapons;
    private int remaining;
    private boolean frozen;
    private boolean eligible;
    private boolean packetHold;
    private boolean useOwned;
    private float forward;
    private float lateral;
    private double freezeRemaining;
    private double cooldown;

    public TimerRangeModule(WeaponsModule weapons) {
        super("timerrange", "Timer Range", ModuleCategory.COMBAT);
        this.weapons = weapons;
    }

    @Override
    public boolean listens(int t) {
        return t == 0 || t == 1 || t == 3;
    }

    public synchronized boolean frozenOrAdvancing() {
        return this.isEnabled() && (this.remaining > 0 || this.frozen);
    }

    private boolean sword(ClientContext c) {
        ItemStack stack;
        ItemStack itemStack = stack = c.player() == null ? null : c.player().func_70694_bm();
        if (stack == null) {
            return false;
        }
        int index = Item.func_150891_b((Item)stack.func_77973_b()) - 267;
        return Integer.compareUnsigned(index, 16) <= 0 && (66083 >>> index & 1) != 0;
    }

    private void beginFreeze(ClientContext c) {
        MinecraftFields.timer((Minecraft)c.minecraft()).field_74278_d = 0.0f;
        this.frozen = true;
        if (this.choice("mode") == 1) {
            this.packetHold = true;
        } else if (this.flag("block_while_frozen") && this.sword(c)) {
            KeyBinding key = c.minecraft().field_71474_y.field_74313_G;
            KeyState.set(key, true);
            KeyBinding.func_74507_a((int)key.func_151463_i());
            this.useOwned = true;
        }
    }

    @Override
    public synchronized void onEvent(ClientContext c, SemanticEvent e) {
        if (e.type == 3) {
            if (this.packetHold) {
                e.dispatchMode = 1;
            }
        } else if (e.type == 0) {
            this.tick(c);
        } else {
            Timer timer = MinecraftFields.timer(c.minecraft());
            if (this.frozen) {
                this.freezeRemaining -= e.elapsedSeconds;
                if (this.freezeRemaining > 0.0) {
                    timer.field_74278_d = 0.0f;
                    return;
                }
                timer.field_74278_d = 1.0f;
                this.packetHold = false;
                this.frozen = false;
                if (this.choice("mode") != 1 && this.flag("block_while_frozen") && this.sword(c)) {
                    KeyState.set(c.minecraft().field_71474_y.field_74313_G, false);
                    this.useOwned = false;
                }
                if (this.choice("mode") == 1) {
                    timer.field_74279_e = this.remaining;
                }
            }
            if (this.cooldown > 0.0) {
                this.cooldown -= e.elapsedSeconds;
            } else {
                EntityPlayer target = GameHooks.target();
                if (this.eligible && c.inputReady() && target != null) {
                    Vec3 velocity = new Vec3(c.player().field_70159_w, c.player().field_70181_x, c.player().field_70179_y);
                    Vec3 self = TimingAccess.position((Entity)c.player()).func_72441_c(0.0, 1.62, 0.0);
                    Vec3 position = TimingAccess.position((Entity)target);
                    Vec3 desired = TimingAccess.server((Entity)target);
                    int targetTicks = TimingAccess.interpolationTicks((Entity)target);
                    int mode = this.choice("mode");
                    float yaw = (float)(-3.1415927410125732 - (double)c.player().field_70177_z * (Math.PI / 180));
                    float pitch = Float.intBitsToFloat(Float.floatToRawIntBits(c.player().field_70125_A) + Integer.MIN_VALUE);
                    float cosine = RotationMath.cosine(yaw);
                    float sine = RotationMath.sine(yaw);
                    pitch = (float)((double)pitch * (Math.PI / 180));
                    float pitchCos = Float.intBitsToFloat(Float.floatToRawIntBits(RotationMath.cosine(pitch)) ^ Integer.MIN_VALUE);
                    Vec3 direction = new Vec3((double)(sine * pitchCos), (double)RotationMath.sine(pitch), (double)(cosine * pitchCos));
                    int steps = RecoveredMath.truncateInt(this.number(mode == 0 ? "duration" : "duration_legit"));
                    for (int step = 1; step <= steps; ++step) {
                        double distance;
                        double[] box = new double[]{position.field_72450_a - 0.4, position.field_72448_b - 0.1, position.field_72449_c - 0.4, position.field_72450_a + 0.4, position.field_72448_b + 1.9, position.field_72449_c + 0.4};
                        if (PredictionGeometry.ray(box, self, PredictionGeometry.scale(direction, 3.0)) && (distance = TimingAccess.squared(self, PredictionGeometry.clamp(box, self))) > 0.0) {
                            float radius = this.number("min_dist");
                            if ((double)(radius * radius) > distance) {
                                return;
                            }
                            float count = step;
                            if (mode == 1) {
                                this.beginFreeze(c);
                            } else {
                                timer.field_74279_e = count;
                            }
                            this.remaining = step;
                            this.freezeRemaining = (double)(count - e.timerRenderPartialTicks) * 0.05;
                            this.cooldown = this.number("cooldown");
                            return;
                        }
                        Vec3 motion = PredictionGeometry.movement(c.player().field_70177_z, this.forward, this.lateral, c.player().func_70689_ay());
                        velocity = velocity.func_178787_e(motion);
                        self = self.func_178787_e(velocity);
                        velocity = PredictionGeometry.scale(velocity, 0.546);
                        if (mode == 1) {
                            double length = RotationMath.hypot(velocity.field_72450_a, velocity.field_72449_c);
                            Vec3 difference = self.func_178788_d(desired);
                            double scale = length / RotationMath.hypot(difference.field_72450_a, difference.field_72449_c);
                            Vec3 change = PredictionGeometry.scale(difference, scale);
                            desired = desired.func_72441_c(change.field_72450_a, 0.0, change.field_72449_c);
                        }
                        if (targetTicks <= 0) continue;
                        position = position.func_178787_e(PredictionGeometry.scale(desired.func_178788_d(position), 1.0 / (double)targetTicks));
                        --targetTicks;
                    }
                }
            }
        }
    }

    private void tick(ClientContext c) {
        GameSettings keys = c.minecraft().field_71474_y;
        EntityPlayer target = GameHooks.target();
        if (this.remaining > 0) {
            MovingObjectPosition hit;
            if ((--this.remaining | this.choice("mode")) == 0) {
                this.beginFreeze(c);
            }
            if (c.inputReady() && target != null && (hit = c.minecraft().field_71476_x) != null && hit.field_72313_a == MovingObjectPosition.MovingObjectType.ENTITY) {
                MinecraftFields.setLeftClickCounter(c.minecraft(), 0);
                KeyBinding.func_74507_a((int)keys.field_74312_F.func_151463_i());
            }
        } else {
            this.eligible = false;
            if (!(!c.inputReady() || target == null || 3.0 > GameHooks.targetDistanceSquared() || !c.player().field_70122_E || target.field_70737_aN > 1 || this.flag("require_mouse_pressed") && !AttackInput.pressed(c) || this.flag("require_weapon") && !this.weapons.isWeapon((EntityPlayer)c.player()) || this.flag("require_not_using_item") && c.player().func_71039_bw() || c.player().field_70181_x > 0.0 || keys.field_74314_A.func_151470_d())) {
                Vec3 self = TimingAccess.position((Entity)c.player()).func_72441_c(0.0, 1.62, 0.0);
                Vec3 remote = TimingAccess.server((Entity)target).func_72441_c(0.0, 1.62, 0.0);
                if (TimerRangeModule.clearWorldRay((World)c.world(), self, remote)) {
                    float f = this.forward = keys.field_74351_w.func_151470_d() ? 1.0f : 0.0f;
                    if (keys.field_74368_y.func_151470_d()) {
                        this.forward += -1.0f;
                    }
                    float f2 = this.lateral = keys.field_74370_x.func_151470_d() ? 1.0f : 0.0f;
                    if (keys.field_74366_z.func_151470_d()) {
                        this.lateral += -1.0f;
                    }
                    this.eligible = this.forward > 0.0f;
                }
            }
        }
    }

    public static boolean clearWorldRay(World world, Vec3 from, Vec3 to) {
        return world.func_147447_a(from, to, false, true, true) == null;
    }

    @Override
    protected synchronized void onDisable(ClientContext c) {
        MinecraftFields.timer((Minecraft)c.minecraft()).field_74278_d = 1.0f;
        this.packetHold = false;
        this.frozen = false;
        this.remaining = 0;
        if (this.useOwned) {
            KeyState.restore(c.minecraft().field_71474_y.field_74313_G);
            this.useOwned = false;
        }
    }

    @Override
    public synchronized void onWorldUnload(ClientContext c) {
        this.reset(c);
    }

    private void reset(ClientContext c) {
        MinecraftFields.timer((Minecraft)c.minecraft()).field_74278_d = 1.0f;
        if (this.useOwned) {
            KeyState.restore(c.minecraft().field_71474_y.field_74313_G);
        }
        this.useOwned = false;
        this.eligible = false;
        this.packetHold = false;
        this.frozen = false;
        this.remaining = 0;
        this.lateral = 0.0f;
        this.forward = 0.0f;
        this.cooldown = 0.0;
        this.freezeRemaining = 0.0;
    }

    @Override
    public String statusText() {
        if (!this.findSetting("mode").isConfigured()) {
            return null;
        }
        int index = this.choice("mode");
        return StatusText.label(this.getName(), index);
    }
}

