package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.ModuleActionService;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.hook.GameHooks;
import dev.slinky.client.inventory.ConsumableDelay;
import dev.slinky.client.inventory.InventoryActions;
import dev.slinky.client.packet.TimingAccess;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.impl.WeaponsModule;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.entity.player.InventoryPlayer;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;

public strictfp final class AutoRodModule
extends EvidenceModule {
    private final ModuleManager modules;
    private final WeaponsModule weapons;
    private final ConsumableDelay switchDelay = new ConsumableDelay();
    private final RecoveredRandom.Smooth throwRandom = new RecoveredRandom.Smooth();
    private final RecoveredRandom.Smooth throwGate = new RecoveredRandom.Smooth();
    private int phase;
    private int previous = -1;
    private int selected;
    private int retract;
    private float timer;
    private boolean cancel;
    private boolean rod;
    private boolean inputSeen;
    private InventoryPlayer owner;

    public AutoRodModule(ModuleManager modules, WeaponsModule weapons) {
        super("autorod", "Auto Rod", ModuleCategory.UTILITY);
        this.modules = modules;
        this.weapons = weapons;
    }

    @Override
    public boolean listens(int type) {
        return type == 0 || type == 4 || type == 5 || type == 14;
    }

    @Override
    protected void onEnable(ClientContext c) {
        this.phase = 0;
    }

    private void restore() {
        if (this.owner != null && this.previous != -1) {
            this.owner.field_70461_c = this.previous;
        }
        this.previous = -1;
        this.owner = null;
    }

    private void release() {
        ModuleActionService.release(this);
    }

    private float delay() {
        return this.flag("randomize_delays") ? this.switchDelay.switching(this.number("delay"), RecoveredRandom.now(), RecoveredRandom.SHARED) : this.number("delay");
    }

    public static int choose(int[] types, boolean throwables) {
        int candidate = -1;
        for (int i = 0; i < 9; ++i) {
            if ((types[i] == 332 || types[i] == 344) && throwables) {
                return i;
            }
            if (types[i] != 346) continue;
            candidate = i;
            if (throwables) continue;
            return i;
        }
        return candidate;
    }

    private int scan(InventoryPlayer inventory) {
        int candidate = -1;
        this.rod = false;
        for (int i = 0; i < 9; ++i) {
            int type = InventoryActions.type(inventory.func_70301_a(i));
            if ((type == 332 || type == 344) && this.flag("allow_throwables")) {
                return i;
            }
            if (type != 346) continue;
            this.rod = true;
            candidate = i;
            if (this.flag("allow_throwables")) continue;
            return i;
        }
        return candidate;
    }

    public static int retractTicks(Vec3 origin, Vec3 target, float speed) {
        float delay;
        if (target == null) {
            delay = 10.0f / speed;
        } else {
            Vec3 closest = new Vec3(RotationMath.clamp(target.field_72450_a - 0.3, target.field_72450_a + 0.3, origin.field_72450_a), RotationMath.clamp(target.field_72448_b, target.field_72448_b + 1.8, origin.field_72448_b), RotationMath.clamp(target.field_72449_c - 0.3, target.field_72449_c + 0.3, origin.field_72449_c));
            delay = (float)(RotationMath.distance(origin, closest) / (double)speed);
        }
        return RecoveredMath.truncateInt(RecoveredMath.ceiling(delay));
    }

    private float throwingDelay() {
        float speed = this.number("throw_speed");
        if (!this.flag("randomize_delays")) {
            return 20.0f / speed;
        }
        double now = RecoveredRandom.now();
        RecoveredRandom r = RecoveredRandom.SHARED;
        float result = 20.0f / (speed * this.throwRandom.sample(0.5f, 1.0f, 1.0, now, r));
        if (this.throwGate.gate(0.01f, 0.03f, 30.0, now, r)) {
            result += r.interval(1.0f, 2.0f);
        }
        return result;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        block23: {
            block25: {
                block24: {
                    block22: {
                        if (e.type != 4 || e.module != this) break block22;
                        if (!this.cancel) {
                            if (this.isHoldBinding()) {
                                this.cancel = true;
                            } else {
                                if (this.phase == 6) {
                                    return;
                                }
                                if (this.phase == 3) {
                                    this.phase = 7;
                                }
                            }
                            e.cancelled = true;
                        }
                        break block23;
                    }
                    if (e.type != 14) break block24;
                    if (!e.active && c.ready() && InventoryActions.type(c.player().func_70694_bm()) == 346) {
                        if (this.inputSeen) {
                            e.cancelled = true;
                        } else {
                            this.inputSeen = true;
                        }
                    }
                    break block23;
                }
                if (e.type != 0 || !c.inputReady()) break block23;
                if (!this.cancel) break block25;
                this.restore();
                this.release();
                this.modules.requestEnabled(this, false);
                this.cancel = false;
                break block23;
            }
            int pass = 0;
            while (true) {
                block32: {
                    block26: {
                        block34: {
                            block36: {
                                block35: {
                                    int slot;
                                    int current;
                                    InventoryPlayer inv;
                                    block33: {
                                        block30: {
                                            block31: {
                                                block29: {
                                                    block28: {
                                                        block27: {
                                                            if (pass >= 3) break block26;
                                                            MovingObjectPosition hit = c.minecraft().field_71476_x;
                                                            if (!this.flag("require_not_mouse_over") || hit == null || hit.field_72313_a != MovingObjectPosition.MovingObjectType.ENTITY) break block27;
                                                            this.restore();
                                                            this.release();
                                                            this.phase = 6;
                                                            break block26;
                                                        }
                                                        if (this.phase == 7) {
                                                            this.restore();
                                                            this.release();
                                                            this.phase = 0;
                                                            return;
                                                        }
                                                        if (this.retract != 0) {
                                                            --this.retract;
                                                        }
                                                        if (!(this.timer > 0.0f)) break block28;
                                                        this.timer -= 1.0f;
                                                        if (this.timer > 0.0f) break block26;
                                                    }
                                                    inv = c.player().field_71071_by;
                                                    current = inv.field_70461_c;
                                                    if (this.phase <= 1 || current == this.selected) break block29;
                                                    this.release();
                                                    this.previous = -1;
                                                    this.owner = null;
                                                    this.phase = 6;
                                                    break block26;
                                                }
                                                if (this.phase > 5) break block26;
                                                if (this.phase != 0) break block30;
                                                slot = this.scan(inv);
                                                if (slot < 0 || !ModuleActionService.claim(this)) break block31;
                                                this.owner = inv;
                                                this.previous = current;
                                                this.selected = slot;
                                                if (this.flag("always_switch_to_weapon")) {
                                                    int weapon = this.weapons.firstAllowedSlot(inv);
                                                    if (weapon != -1) {
                                                        this.previous = weapon;
                                                    }
                                                    current = this.previous;
                                                }
                                                this.phase = this.selected == current ? 2 : 1;
                                                break block32;
                                            }
                                            this.phase = 6;
                                            break block26;
                                        }
                                        if (this.phase != 1) break block33;
                                        inv.field_70461_c = this.selected;
                                        this.phase = 2;
                                        this.inputSeen = false;
                                        break block34;
                                    }
                                    if (this.phase != 2) break block35;
                                    slot = this.scan(inv);
                                    if (slot < 0) {
                                        this.phase = 5;
                                        return;
                                    }
                                    if (slot == current) {
                                        InventoryActions.pressCount(c.minecraft().field_71474_y.field_74313_G, 1);
                                        if (this.rod) {
                                            this.phase = 3;
                                            EntityPlayer target = GameHooks.target();
                                            Vec3 targetPos = target == null ? null : TimingAccess.server((Entity)target);
                                            this.retract = AutoRodModule.retractTicks(new Vec3(c.player().field_70165_t, c.player().field_70163_u + 1.62, c.player().field_70161_v), targetPos, this.number("retract_speed"));
                                            this.timer = this.delay() + this.timer;
                                            return;
                                        }
                                        if (!this.isHoldBinding()) {
                                            this.phase = 5;
                                            this.timer = this.delay() + this.timer;
                                        } else {
                                            this.timer = this.throwingDelay() + this.timer;
                                        }
                                        return;
                                    }
                                    this.phase = 1;
                                    this.selected = slot;
                                    this.timer = this.delay() + this.timer;
                                    break block32;
                                }
                                if (this.phase != 3) break block36;
                                if (this.retract != 0) break block26;
                                this.phase = this.previous == this.selected ? 4 : 5;
                                break block34;
                            }
                            if (this.phase == 4) {
                                setCurrentItem(c.player().field_71071_by, (this.previous + 1) % 9);
                                this.phase = 5;
                                return;
                            }
                            if (this.phase != 5) break block34;
                            this.phase = 6;
                            this.restore();
                            this.release();
                            this.timer = this.delay() + this.timer;
                            break block26;
                        }
                        this.timer = this.delay() + this.timer;
                        break block32;
                    }
                    if (this.phase == 6) {
                        if (this.isHoldBinding()) {
                            this.phase = 0;
                        } else {
                            this.modules.requestEnabled(this, false);
                        }
                    }
                    return;
                }
                ++pass;
            }
        }
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.restore();
        this.release();
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.restore();
        this.release();
        this.cancel = false;
        this.phase = 0;
        this.timer = 0.0f;
        this.retract = 0;
        this.inputSeen = false;
    }

    private static void setCurrentItem(net.minecraft.entity.player.InventoryPlayer inv, int slot) {
        try {
            java.lang.reflect.Field f = net.minecraft.entity.player.InventoryPlayer.class.getDeclaredField("field_70461_c");
            f.setAccessible(true);
            f.setInt(inv, slot);
        } catch (Throwable ignored) {}
    }
}
