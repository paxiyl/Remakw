package dev.slinky.module.impl;

import dev.slinky.client.AttackInput;
import dev.slinky.client.ClientContext;
import dev.slinky.client.ModuleActionService;
import dev.slinky.client.RelationshipService;
import dev.slinky.client.SemanticEvent;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.impl.WeaponsModule;
import net.minecraft.client.entity.EntityOtherPlayerMP;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.util.MovingObjectPosition;

public final class AutoWeaponModule
extends EvidenceModule {
    private final WeaponsModule weapons;
    public final State state = new State();

    public AutoWeaponModule(WeaponsModule weapons) {
        super("autoweapon", "Auto Weapon", ModuleCategory.COMBAT);
        this.weapons = weapons;
    }

    @Override
    public boolean listens(int type) {
        return type == 25;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    @Override
    public void onEvent(ClientContext context, SemanticEvent event) {
        if (context.inputReady() && !context.player().func_71039_bw() && (!this.flag("require_mouse_pressed") || AttackInput.pressed(context))) {
            MovingObjectPosition hit = context.minecraft().field_71476_x;
            if (hit != null && hit.field_72313_a == MovingObjectPosition.MovingObjectType.ENTITY && hit.field_72308_g instanceof EntityOtherPlayerMP && RelationshipService.hostile(hit.field_72308_g) && !this.weapons.isWeapon((EntityPlayer)context.player())) {
                int current = context.player().field_71071_by.field_70461_c;
                int selected = this.weapons.firstAllowedSlot(context.player().field_71071_by);
                if (selected == -1 || selected == current) {
                    this.state.reset();
                } else if (!this.state.waiting(this.number("activation_time")) && ModuleActionService.claim(this)) {
                    try {
                        context.player().field_71071_by.field_70461_c = selected;
                    }
                    finally {
                        ModuleActionService.release(this);
                    }
                }
            } else {
                this.state.reset();
            }
        } else {
            this.state.reset();
        }
    }

    @Override
    protected void onDisable(ClientContext context) {
        this.state.reset();
        ModuleActionService.release(this);
    }

    @Override
    public void onWorldUnload(ClientContext context) {
        this.state.reset();
        ModuleActionService.release(this);
    }

    public static final class State {
        public int selectionDelayTicks;

        public boolean waiting(float activationTime) {
            if (activationTime > (float)this.selectionDelayTicks) {
                ++this.selectionDelayTicks;
                return true;
            }
            return false;
        }

        public void reset() {
            this.selectionDelayTicks = 0;
        }
    }
}

