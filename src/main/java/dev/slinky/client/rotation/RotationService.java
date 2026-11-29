package dev.slinky.client.rotation;

import dev.slinky.client.ClientContext;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.numeric.FloatNumeric;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.inject.ReflectionHelper;
import java.lang.reflect.Field;
import net.minecraft.client.entity.EntityPlayerSP;
import net.minecraft.client.settings.GameSettings;
import net.minecraft.client.settings.KeyBinding;
import net.minecraft.entity.Entity;

public strictfp final class RotationService {
    private static int priority;
    private static int deltaAge;
    private static float quantum;
    private static float pendingYaw;
    private static float pendingPitch;
    private static float manualYaw;
    private static float manualPitch;
    private static float cameraYaw;
    private static float cameraPitch;
    private static float retainedYaw;
    private static float retainedPitch;
    private static float savedMouseYaw;
    private static float savedMousePitch;
    private static float displayYaw;
    private static float displayPitch;
    private static boolean active;
    private static boolean useRetained;
    private static boolean remap;
    private static boolean keysRemapped;
    private static boolean restoreCameraPending;
    private static boolean mousePending;
    private static int savedKeys;
    private static KeyBinding[] remappedKeys;
    private static Entity mouseEntity;
    private static final RotationSnapshot camera;
    private static final RotationSnapshot renderInfo;
    private static final Field PRESSED;

    private RotationService() {
    }

    public static void beginFrame(ClientContext context, double elapsedSeconds, float partialTicks) {
        if (!context.ready()) {
            RotationService.reset(context);
        } else {
            int previousAge;
            float sensitivity = context.minecraft().field_71474_y.field_74341_c * 0.6f + 0.2f;
            quantum = sensitivity * sensitivity * sensitivity * 8.0f * 0.15f;
            if ((previousAge = deltaAge++) > 0) {
                pendingPitch = 0.0f;
                pendingYaw = 0.0f;
            }
            priority = 0;
        }
    }

    public static boolean claim(int requested) {
        if (Integer.compareUnsigned(requested, priority) < 0) {
            return false;
        }
        priority = requested;
        return true;
    }

    public static boolean storedRotationValid() {
        return active;
    }

    public static float storedYaw() {
        return retainedYaw;
    }

    public static float storedPitch() {
        return retainedPitch;
    }

    public static float cameraYaw() {
        return cameraYaw;
    }

    public static float cameraPitch() {
        return cameraPitch;
    }

    public static float pendingYaw() {
        return pendingYaw;
    }

    public static float pendingPitch() {
        return pendingPitch;
    }

    public static float manualYaw() {
        return manualYaw;
    }

    public static float manualPitch() {
        return manualPitch;
    }

    public static void clearManual() {
        manualPitch = 0.0f;
        manualYaw = 0.0f;
    }

    public static void retain(ClientContext context, boolean retained, float yaw, float pitch) {
        RotationService.endMovement(context);
        if (!active && context.player() != null) {
            active = true;
            cameraYaw = context.player().field_70177_z;
            cameraPitch = context.player().field_70125_A;
        }
        useRetained = retained;
        retainedYaw = yaw;
        retainedPitch = pitch;
        remap = false;
    }

    public static void applyPending(ClientContext context) {
        RotationService.applyPending(context, false);
    }

    public static void applyPending(ClientContext context, boolean alsoArm) {
        if (context.player() != null && quantum != 0.0f) {
            float yawStep = RotationService.quantize(pendingYaw, quantum);
            float pitchStep = RotationService.quantize(pendingPitch, quantum);
            pendingYaw -= yawStep;
            pendingPitch -= pitchStep;
            if (yawStep != 0.0f || pitchStep != 0.0f) {
                float yaw = yawStep + context.player().field_70177_z;
                float pitch = pitchStep + context.player().field_70125_A;
                RotationService.setRotation((Entity)context.player(), yaw, pitch, true);
                if (alsoArm) {
                    RotationService.setArms(context, yaw, pitch);
                }
            }
        }
    }

    public static void add(float yaw, float pitch) {
        pendingYaw += yaw;
        pendingPitch += pitch;
        deltaAge = 0;
    }

    public static void manualDelta(float yaw, float pitch) {
        manualYaw += yaw;
        manualPitch += pitch;
    }

    public static boolean mouseAngles(Entity entity, ClientContext context, float yaw, float pitch) {
        return false;
    }

    public static void prepareMouse(ClientContext context) {
        RotationService.closeMouse();
        EntityPlayerSP player = context.player();
        if (player != null) {
            savedMouseYaw = player.field_70177_z;
            savedMousePitch = player.field_70125_A;
            if (restoreCameraPending) {
                restoreCameraPending = false;
                RotationService.setRotation((Entity)player, cameraYaw, cameraPitch, true);
            }
            if (active) {
                mousePending = true;
                mouseEntity = player;
                RotationService.setRotation((Entity)player, cameraYaw, cameraPitch, false);
            }
        }
    }

    private static void finishMouse(Entity player) {
        if (mousePending) {
            if (player != mouseEntity) {
                RotationService.closeMouse();
            } else {
                cameraYaw = player.field_70177_z;
                cameraPitch = player.field_70125_A;
                RotationService.closeMouse();
            }
        }
    }

    private static void closeMouse() {
        Entity player = mousePending ? mouseEntity : null;
        mousePending = false;
        mouseEntity = null;
        if (player != null) {
            RotationService.setRotation(player, savedMouseYaw, savedMousePitch, true);
        }
    }

    public static void endRender() {
        RotationService.endRenderInfo();
        RotationService.endCamera();
        RotationService.closeMouse();
    }

    public static void beforeDisplay(ClientContext context) {
        if (context.ready()) {
            float yaw = context.player().field_70177_z - displayYaw;
            float pitch = context.player().field_70125_A - displayPitch;
            if (((Float.floatToRawIntBits(yaw) | Float.floatToRawIntBits(pitch)) & Integer.MAX_VALUE) != 0) {
                RotationService.manualDelta(yaw, pitch);
            }
        }
    }

    public static void afterDisplay(ClientContext context) {
        if (context.ready()) {
            displayYaw = context.player().field_70177_z;
            displayPitch = context.player().field_70125_A;
        }
    }

    public static void restoreCamera(float yaw, float pitch) {
        cameraYaw = RotationMath.wrap(yaw - cameraYaw) + cameraYaw;
        cameraPitch = pitch;
        restoreCameraPending = true;
    }

    public static float quantize(float value, float quantum) {
        if (quantum != 0.0f && (-quantum >= value || value >= quantum)) {
            float quotient = value / quantum;
            float whole = FloatNumeric.truncate(quotient);
            return whole * quantum;
        }
        return 0.0f;
    }

    public static void finishFrame(ClientContext context, SemanticEvent event) {
        RotationService.endMovement(context);
        if (context.ready()) {
            boolean requested = event.active;
            if (requested) {
                if (!active) {
                    cameraYaw = context.player().field_70177_z;
                    cameraPitch = context.player().field_70125_A;
                }
                active = true;
                useRetained = event.overrideRotation;
                retainedYaw = event.yaw;
                retainedPitch = event.pitch;
                remap = event.remapMovement;
            } else if (active) {
                active = false;
                float yaw = useRetained ? retainedYaw : cameraYaw;
                float pitch = useRetained ? retainedPitch : cameraPitch;
                yaw = RotationMath.wrap(yaw - context.player().field_70177_z) + context.player().field_70177_z;
                RotationService.setRotation((Entity)context.player(), yaw, pitch, true);
                RotationService.setArms(context, yaw, pitch);
            }
        }
    }

    public static int remapMask(int mask, float yawDifference) {
        int forward = (mask & 1) - (mask >>> 1 & 1);
        int sideways = (mask >>> 2 & 1) - (mask >>> 3 & 1);
        if (forward == 0 && sideways == 0) {
            return 0;
        }
        int sector = forward == 0 ? (sideways == 1 ? 2 : 6) : (forward == -1 ? 5 - (sideways + 1) : (sideways == 1 ? 1 : (sideways == -1 ? 7 : 0)));
        float divided = RotationMath.wrap(yawDifference) / 45.0f;
        float rounded = FloatNumeric.round(divided);
        int[] table = new int[]{1, 5, 4, 6, 2, 10, 8, 9};
        return table[RecoveredMath.truncateInt(rounded) + sector & 7];
    }

    private static KeyBinding[] movementKeys(ClientContext context) {
        GameSettings g = context.minecraft().field_71474_y;
        return new KeyBinding[]{g.field_74351_w, g.field_74368_y, g.field_74370_x, g.field_74366_z};
    }

    public static void beginMovement(ClientContext context) {
        if (remap && !keysRemapped) {
            if (context.inputReady()) {
                RotationService.captureMovement(RotationService.movementKeys(context), context.player().field_70177_z - retainedYaw);
            }
            keysRemapped = true;
        }
    }

    private static void captureMovement(KeyBinding[] keys, float yawDifference) {
        remappedKeys = keys;
        savedKeys = 0;
        for (int i = 0; i < 4; ++i) {
            if (!keys[i].func_151470_d()) continue;
            savedKeys |= 1 << i;
        }
        int mask = RotationService.remapMask(savedKeys, yawDifference);
        RotationService.setKeys(keys, mask);
        keysRemapped = true;
    }

    public static void endMovement(ClientContext context) {
        if (context == null) {
            if (remappedKeys != null) {
                RotationService.setKeys(remappedKeys, savedKeys);
            }
            remappedKeys = null;
        }
        if (keysRemapped) {
            if (context != null && context.inputReady()) {
                RotationService.setKeys(RotationService.movementKeys(context), savedKeys);
                remappedKeys = null;
            }
            remap = false;
            keysRemapped = false;
        }
    }

    public static void beginCamera(ClientContext context) {
        if (mousePending && mouseEntity != context.player()) {
            RotationService.closeMouse();
        }
        if (active && RotationService.camera.entity == null && context.player() != null) {
            if (context.minecraft().field_71438_f != null) {
                context.minecraft().field_71438_f.func_174979_m();
            }
            RotationService.finishMouse((Entity)context.player());
            RotationService.captureCamera((Entity)context.player());
        }
    }

    private static void captureCamera(Entity entity) {
        camera.capture(entity);
    }

    public static void endCamera() {
        camera.restore();
    }

    public static void beginRenderInfo(ClientContext context) {
        if (active && RotationService.renderInfo.entity == null) {
            renderInfo.capture((Entity)context.player());
        }
    }

    public static void endRenderInfo() {
        renderInfo.restore();
    }

    public static float renderViewPitch(float vanilla) {
        return active ? cameraPitch : vanilla;
    }

    public static float renderViewYaw(float vanilla) {
        return active ? cameraYaw : vanilla;
    }

    private static void setRotation(Entity entity, float yaw, float pitch, boolean previous) {
        entity.field_70177_z = yaw;
        entity.field_70125_A = RotationMath.clamp(-90.0f, 90.0f, pitch);
        if (previous) {
            entity.field_70126_B = yaw;
            entity.field_70127_C = entity.field_70125_A;
        }
    }

    private static void setArms(ClientContext context, float yaw, float pitch) {
        context.player().field_71163_h = yaw;
        context.player().field_71164_i = pitch;
        context.player().field_71154_f = yaw;
        context.player().field_71155_g = pitch;
    }

    private static void setKeys(KeyBinding[] keys, int mask) {
        try {
            for (int i = 0; i < 4; ++i) {
                PRESSED.setBoolean(keys[i], (mask & 1 << i) != 0);
            }
        }
        catch (IllegalAccessException var3) {
            throw new IllegalStateException(var3);
        }
    }

    public static void reset(ClientContext context) {
        RotationService.endRender();
        RotationService.endMovement(null);
        remap = false;
        useRetained = false;
        active = false;
        deltaAge = 0;
        priority = 0;
        quantum = 0.0f;
        mousePending = false;
        restoreCameraPending = false;
        mouseEntity = null;
        manualPitch = 0.0f;
        manualYaw = 0.0f;
        pendingPitch = 0.0f;
        pendingYaw = 0.0f;
        displayPitch = 0.0f;
        displayYaw = 0.0f;
        retainedPitch = 0.0f;
        retainedYaw = 0.0f;
        cameraPitch = 0.0f;
        cameraYaw = 0.0f;
        savedMousePitch = 0.0f;
        savedMouseYaw = 0.0f;
        savedKeys = 0;
    }

    static {
        camera = new RotationSnapshot();
        renderInfo = new RotationSnapshot();
        PRESSED = ReflectionHelper.findField(KeyBinding.class, "pressed", "field_74513_e");
    }

    private strictfp static final class RotationSnapshot {
        Entity entity;
        float yaw;
        float pitch;
        float prevYaw;
        float prevPitch;

        private RotationSnapshot() {
        }

        void capture(Entity value) {
            if (this.entity == null && value != null) {
                this.entity = value;
                this.yaw = value.field_70177_z;
                this.pitch = value.field_70125_A;
                this.prevYaw = value.field_70126_B;
                this.prevPitch = value.field_70127_C;
                RotationService.setRotation(value, cameraYaw, cameraPitch, true);
            }
        }

        void restore() {
            if (this.entity != null) {
                RotationService.setRotation(this.entity, this.yaw, this.pitch, false);
                this.entity.field_70126_B = this.prevYaw;
                this.entity.field_70127_C = RotationMath.clamp(-90.0f, 90.0f, this.prevPitch);
                this.entity = null;
            }
        }
    }
}

