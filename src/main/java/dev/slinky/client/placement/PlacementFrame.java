package dev.slinky.client.placement;

import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.action.ActionAccess;
import dev.slinky.client.action.ActionConstants;
import dev.slinky.client.placement.PlacementSelection;
import dev.slinky.client.rotation.RotationService;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import net.minecraft.block.Block;
import net.minecraft.client.settings.GameSettings;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.BlockPos;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;

public interface PlacementFrame {
    public boolean ready();

    public boolean ground();

    public int hurt();

    public boolean mounted();

    public boolean jump();

    public Vec3 position();

    public Vec3 eye();

    public AxisAlignedBB box();

    public double[] velocity();

    public float yaw();

    public float pitch();

    public int block(int var1, int var2, int var3);

    public MovingObjectPosition ray(Vec3 var1, Vec3 var2);

    public MovingObjectPosition hit();

    public boolean heldBlock();

    public void select(boolean var1, boolean var2);

    public void press();

    public void disable();

    public boolean claim(int var1);

    public boolean rotationAvailable();

    public float storedYaw();

    public float storedPitch();

    public float offsetYaw();

    public float offsetPitch();

    public void publish(float var1, float var2);

    public void movement(int var1);

    public void restoreMovement();

    public static final class Game
    implements PlacementFrame {
        private final ClientContext c;
        private final ModuleManager modules;
        private final Module token;

        public Game(ClientContext c, ModuleManager modules, Module token) {
            this.c = c;
            this.modules = modules;
            this.token = token;
        }

        @Override
        public boolean ready() {
            return this.c.inputReady();
        }

        @Override
        public boolean ground() {
            return this.c.player().field_70122_E;
        }

        @Override
        public int hurt() {
            return this.c.player().field_70737_aN;
        }

        @Override
        public boolean mounted() {
            return this.c.player().field_70154_o != null;
        }

        @Override
        public boolean jump() {
            return KeyState.physical(this.c.minecraft().field_71474_y.field_74314_A);
        }

        @Override
        public Vec3 position() {
            return new Vec3(this.c.player().field_70165_t, this.c.player().field_70163_u, this.c.player().field_70161_v);
        }

        @Override
        public Vec3 eye() {
            return this.c.player().func_174824_e((float)ActionConstants.d(1374064));
        }

        @Override
        public AxisAlignedBB box() {
            return this.c.player().func_174813_aQ();
        }

        @Override
        public double[] velocity() {
            return new double[]{this.c.player().field_70159_w, this.c.player().field_70181_x, this.c.player().field_70179_y};
        }

        @Override
        public float yaw() {
            return this.c.player().field_70177_z;
        }

        @Override
        public float pitch() {
            return this.c.player().field_70125_A;
        }

        @Override
        public int block(int x, int y, int z) {
            return Block.func_149682_b((Block)this.c.world().func_180495_p(new BlockPos(x, y, z)).func_177230_c());
        }

        @Override
        public MovingObjectPosition ray(Vec3 from, Vec3 to) {
            return this.c.world().func_147447_a(from, to, false, true, false);
        }

        @Override
        public MovingObjectPosition hit() {
            return this.c.minecraft().field_71476_x;
        }

        @Override
        public boolean heldBlock() {
            return ActionAccess.isBlock(this.c.player().func_70694_bm());
        }

        @Override
        public void select(boolean force, boolean blockIn) {
            PlacementSelection.select(this.c, (Object)this.token, force, blockIn);
        }

        @Override
        public void press() {
            ActionAccess.increment(this.c.minecraft().field_71474_y.field_74313_G);
        }

        @Override
        public void disable() {
            this.modules.requestEnabled(this.token, false);
        }

        @Override
        public boolean claim(int priority) {
            return RotationService.claim(priority);
        }

        @Override
        public boolean rotationAvailable() {
            return RotationService.storedRotationValid();
        }

        @Override
        public float storedYaw() {
            return RotationService.storedYaw();
        }

        @Override
        public float storedPitch() {
            return RotationService.storedPitch();
        }

        @Override
        public float offsetYaw() {
            return RotationService.pendingYaw();
        }

        @Override
        public float offsetPitch() {
            return RotationService.pendingPitch();
        }

        @Override
        public void publish(float yaw, float pitch) {
            RotationService.add(yaw, pitch);
        }

        @Override
        public void movement(int mode) {
            GameSettings g = this.c.minecraft().field_71474_y;
            KeyState.set(g.field_74368_y, mode == 1);
            KeyState.set(g.field_74351_w, false);
            KeyState.set(g.field_74370_x, false);
            KeyState.set(g.field_74366_z, false);
        }

        @Override
        public void restoreMovement() {
            GameSettings g = this.c.minecraft().field_71474_y;
            KeyState.restore(g.field_74368_y);
            KeyState.restore(g.field_74351_w);
            KeyState.restore(g.field_74370_x);
            KeyState.restore(g.field_74366_z);
        }
    }
}

