package dev.slinky.client.hook;

import dev.slinky.client.MinecraftFields;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.hook.RayQueryAdapter;
import dev.slinky.client.hook.RenderHooks;
import dev.slinky.client.hook.TargetCombatStatus;
import dev.slinky.client.inventory.InvWalkControllerInputAdapter;
import dev.slinky.client.packet.NetworkSendAdapter;
import dev.slinky.client.packet.PacketPipeline;
import dev.slinky.client.placement.PlacementSelection;
import dev.slinky.client.rotation.RotationService;
import dev.slinky.module.Module;
import dev.slinky.module.augustus.ClickState;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.impl.ClientSpoofModule;
import dev.slinky.module.impl.NoHurtCamModule;
import dev.slinky.module.impl.SafeWalkModule;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.client.entity.EntityPlayerSP;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.network.NetworkManager;
import net.minecraft.network.Packet;
import net.minecraft.util.MovementInput;
import net.minecraft.world.World;

public final class GameHooks {
    private static ModuleManager modules;
    private static SemanticEvent ray;
    private static double previousDisplaySeconds;
    private static final TargetCombatStatus combat;
    private static boolean uiDrawn;
    private static boolean baseSwing;
    private static int lastTickEvent = -1;

    private GameHooks() {
    }

    public static void install(ModuleManager manager) {
        modules = manager;
        RenderHooks.install(manager);
    }

    private static boolean local(Entity entity) {
        return modules != null && entity == Minecraft.func_71410_x().field_71439_g;
    }

    public static boolean mouseAngles(Entity entity, float yaw, float pitch) {
        return GameHooks.local(entity) && RotationService.mouseAngles(entity, modules.context(), yaw, pitch);
    }

    public static void beginMovement() {
        if (modules != null) {
            RotationService.beginMovement(modules.context());
        }
    }

    public static void endMovement() {
        if (modules != null) {
            RotationService.endMovement(modules.context());
        }
    }

    public static void updateMovement(MovementInput input) {
        GameHooks.beginMovement();
        try {
            input.func_78898_a();
        }
        finally {
            GameHooks.endMovement();
        }
    }

    public static void beginCamera() {
        if (modules != null) {
            RotationService.beginCamera(modules.context());
        }
    }

    public static void endCamera() {
        RotationService.endCamera();
    }

    public static void endRender() {
        RotationService.endRender();
    }

    public static void beginRenderInfo() {
        if (modules != null) {
            RotationService.beginRenderInfo(modules.context());
        }
    }

    public static void endRenderInfo() {
        RotationService.endRenderInfo();
    }

    public static float renderViewPitch(float vanilla) {
        return RotationService.renderViewPitch(vanilla);
    }

    public static float renderViewYaw(float vanilla) {
        return RotationService.renderViewYaw(vanilla);
    }

    public static void beginTick() {
        if (modules != null) {
            combat.select(modules.context(), modules);
        } else {
            combat.reset();
        }
    }

    public static EntityPlayer target() {
        return combat.target();
    }

    public static double targetDistanceSquared() {
        return combat.distanceSquared();
    }

    public static void beforeEntities(World world) {
        if (modules != null && world == modules.context().world()) {
            modules.dispatch(new SemanticEvent(16));
            GameHooks.beginMovement();
            modules.dispatch(new SemanticEvent(17));
        }
    }

    public static void afterEntities(World world) {
        if (modules != null && world == modules.context().world()) {
            modules.dispatch(new SemanticEvent(18));
            if (!modules.context().ready()) {
                GameHooks.endMovement();
            } else {
                SemanticEvent event = new SemanticEvent(13);
                event.active = false;
                event.yaw = RotationService.storedRotationValid() ? RotationService.cameraYaw() : GameHooks.modules.context().player().field_70177_z;
                event.pitch = RotationService.storedRotationValid() ? RotationService.cameraPitch() : GameHooks.modules.context().player().field_70125_A;
                modules.dispatch(event);
                RotationService.finishFrame(modules.context(), event);
                RotationService.applyPending(modules.context(), true);
            }
        }
    }

    public static void abortEntities(World world) {
        if (modules != null && world == modules.context().world()) {
            GameHooks.endMovement();
        }
    }

    public static SemanticEvent beforeMoveFlying(Entity player, float sideways, float forward, float friction) {
        SemanticEvent event = new SemanticEvent(21);
        event.sideways = sideways;
        event.forward = forward;
        event.factor = friction;
        if (!GameHooks.local(player)) {
            return event;
        }
        event.jump = MinecraftFields.jumpTicks((EntityLivingBase)((EntityPlayerSP)player)) > 0 && GameHooks.modules.context().minecraft().field_71474_y.field_74314_A.func_151470_d();
        modules.dispatch(event);
        dev.slinky.script.ScriptHooks.beforeMoveFlying(player);
        return event;
    }

    public static void afterMoveFlying(Entity player, SemanticEvent before) {
        if (GameHooks.local(player)) {
            dev.slinky.script.ScriptHooks.afterMoveFlying(player);
            SemanticEvent event = new SemanticEvent(22);
            event.sideways = before.sideways;
            event.forward = before.forward;
            event.factor = before.factor;
            event.jump = before.jump;
            modules.dispatch(event);
        }
    }

    public static boolean safeWalk(Entity entity) {
        Module module;
        if (GameHooks.local(entity) && (module = modules.find("safewalk")) instanceof SafeWalkModule && ((SafeWalkModule)module).allowed()) {
            return true;
        }
        return entity.func_70093_af();
    }

    public static void beginRay(float partialTicks) {
        ray = null;
        if (modules != null && modules.context().ready()) {
            RotationService.beginFrame(modules.context(), 0.0, partialTicks);
            GameHooks.beginTick();
            // getMouseOver runs once per client tick (Minecraft.runTick, partial ticks exactly 1.0, right before the
            // key bindings are processed), once per rendered frame (partial ticks < 1) and again when a script places
            // a block. Event 0 carries tick-based timers (Fast Place, Hit Select, Fake Lag, Criticals, Clutch clicks),
            // so it fires exactly once per tick, from the runTick call, where the crosshair ray is the freshest.
            int tick = modules.context().player().field_70173_aa;
            if (partialTicks == 1.0f && tick != lastTickEvent) {
                lastTickEvent = tick;
                modules.dispatch(new SemanticEvent(0));
            }
            if (GameHooks.modules.context().minecraft().field_71415_G) {
                ray = new SemanticEvent(8);
                GameHooks.ray.distance = 3.0;
                modules.dispatch(ray);
            }
        }
    }

    public static void afterFrameRender() {
        if (modules != null) {
            uiDrawn = true;
            RenderHooks.beforeDisplay();
        }
    }

    public static strictfp void beforeDisplay() {
        if (modules != null) {
            if (!uiDrawn) {
                RenderHooks.beforeDisplay();
            }
            uiDrawn = false;
            modules.applyPendingChanges();
            GameHooks.beforeDisplay((double)System.nanoTime() / 1.0E9);
        }
    }

    private static strictfp void beforeDisplay(double now) {
        if (previousDisplaySeconds == 0.0) {
            previousDisplaySeconds = now;
        }
        if (!modules.context().ready()) {
            previousDisplaySeconds = now;
        } else {
            RotationService.beforeDisplay(modules.context());
            double elapsed = now - previousDisplaySeconds;
            if (!(0.002 > elapsed)) {
                SemanticEvent frame = new SemanticEvent(1);
                frame.elapsedSeconds = elapsed;
                frame.timerRenderPartialTicks = MinecraftFields.timer((Minecraft)GameHooks.modules.context().minecraft()).field_74281_c;
                modules.dispatch(frame);
                RotationService.applyPending(modules.context(), false);
                previousDisplaySeconds = now;
                RotationService.afterDisplay(modules.context());
            }
        }
    }

    public static boolean customRay() {
        boolean selected;
        boolean bl = selected = ray != null && RayQueryAdapter.update(modules, ray);
        if (ray != null) {
            PlacementSelection.frameReset();
        }
        return selected;
    }

    public static double entityReach(double vanilla) {
        return ray != null && GameHooks.ray.enabled ? GameHooks.ray.distance : vanilla;
    }

    public static float queryReach(float vanilla) {
        return ray != null && GameHooks.ray.enabled ? (float)Math.max((double)vanilla, GameHooks.ray.distance) : vanilla;
    }

    public static float hitboxBorder(float vanilla) {
        return ray == null ? vanilla : (float)((double)vanilla + GameHooks.ray.expand);
    }

    /**
     * Start of the per-tick click section of {@code Minecraft.runTick}, just before vanilla turns the attack key
     * presses into {@code clickMouse} calls. Mirrors OpenAugustus' {@code EventClick}: listeners (event 40) may add
     * clicks, drop them or discard the vanilla ones; the resulting count is written back as the attack key's press
     * count so the unchanged vanilla loop performs exactly that many clicks. Event 41 is Augustus' SilentSlot POST
     * that runs right before it in the same tick.
     *
     * <p>In Augustus the clicker module (AutoClicker) zeroes the attack key's press count and adds its clicks to the
     * event ({@code setPressTime(0); event.addLeftClicks(n)}), which is what lets SmartClicking/PerfectHit see and
     * remove them. Slinky's clickers and the physical mouse arrive as vanilla key presses instead, so while one of
     * the two ported modules is enabled the presses are moved into the event the same way before it is dispatched.
     */
    public static void clickPhase() {
        if (modules == null || !modules.context().ready()) {
            return;
        }
        ClickState.beginTick();
        modules.dispatch(new SemanticEvent(41));
        net.minecraft.client.settings.KeyBinding attack = modules.context().minecraft().field_71474_y.field_74312_F;
        SemanticEvent event = new SemanticEvent(40);
        boolean takeOver = GameHooks.enabled("perfecthit") || GameHooks.enabled("smartclicking") || GameHooks.enabled("knockbackdisplace");
        if (takeOver) {
            event.leftClicks = Math.max(0, ClickState.pressTime(attack));
            ClickState.setPressTime(attack, 0);
        }
        modules.dispatch(event);
        if (takeOver || event.leftClicks != 0 || event.ignoreVanillaClicks) {
            int vanilla = event.ignoreVanillaClicks ? 0 : ClickState.pressTime(attack);
            ClickState.setPressTime(attack, Math.max(0, event.leftClicks + vanilla));
        }
    }

    private static boolean enabled(String id) {
        Module module = modules.find(id);
        return module != null && module.isEnabled();
    }

    /** Head of {@code PlayerControllerMP.attackEntity}: Augustus stamps {@code lastDamageAttackTime} here. */
    public static void attackEntity(Entity entity) {
        ClickState.attackEntity(entity, dev.slinky.module.augustus.Clock.millis());
    }

    public static boolean beforeInteraction(boolean use) {
        if (modules == null) {
            return false;
        }
        if (!use) {
            ClickState.clickExecuted();
            combat.prepare(modules.context());
            clickCounterBefore = MinecraftFields.leftClickCounter(modules.context().minecraft());
        }
        SemanticEvent event = combat.event(14, use);
        modules.dispatch(event);
        if (!use && event.cancelled) {
            Module perfectHit = modules.find("perfecthit");
            if (perfectHit instanceof dev.slinky.module.impl.PerfectHitModule && perfectHit.isEnabled()) {
                ((dev.slinky.module.impl.PerfectHitModule)perfectHit).noteCancelled(modules.context());
            }
        }
        if (use) {
            if (!event.cancelled) {
                dev.slinky.script.ScriptHooks.beginPlace();
            }
            PlacementSelection.capture(modules.context());
        }
        return event.cancelled;
    }

    /** {@code leftClickCounter} when the current {@code clickMouse} started (see {@link #afterInteraction}). */
    private static int clickCounterBefore;

    public static void afterInteraction(boolean use) {
        if (modules != null) {
            if (!use) {
                Module perfectHit = modules.find("perfecthit");
                if (perfectHit instanceof dev.slinky.module.impl.PerfectHitModule && perfectHit.isEnabled()) {
                    ((dev.slinky.module.impl.PerfectHitModule)perfectHit).afterClick(modules.context(), clickCounterBefore);
                }
            }
            modules.dispatch(combat.event(15, use));
            if (use) {
                PlacementSelection.consume(modules.context());
                dev.slinky.script.ScriptHooks.endPlace();
            }
        }
    }

    public static void baseSwing(EntityPlayerSP player) {
        baseSwing = true;
        try {
            player.func_71038_i();
        }
        finally {
            baseSwing = false;
        }
    }

    public static boolean baseSwingOnly() {
        return baseSwing;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    public static void clear() {
        ray = null;
        lastTickEvent = -1;
        combat.clear();
        previousDisplaySeconds = 0.0;
        try {
            RenderHooks.clear();
        }
        finally {
            try {
                PlacementSelection.reset();
            }
            finally {
                try {
                    RotationService.reset(null);
                }
                finally {
                    PacketPipeline.releaseAll(false);
                }
            }
        }
    }

    public static void shutdown() {
        if (modules != null) {
            modules.shutdown();
        }
        PacketPipeline.releaseAll(true);
    }

    public static boolean beforeSend(NetworkManager receiver, Packet<?> packet) {
        if (!NetworkSendAdapter.consumeDirect(receiver, packet) && modules != null) {
            if (!dev.slinky.script.ScriptHooks.packetSending(packet)) {
                return true;
            }
            SemanticEvent event = new SemanticEvent(23);
            event.receiver = receiver;
            event.packet = packet;
            modules.dispatch(event);
            return event.cancelled;
        }
        return false;
    }

    public static void filterModList(Map<String, String> modTags) {
        // Always hide this client-only mod from FML handshake (fixes SP rejection).
        if (modTags != null) {
            ClientSpoofModule.stripModTags(modTags);
        }
    }

    public static void updateController() {
        if (modules != null) {
            SemanticEvent event = new SemanticEvent(25);
            modules.dispatch(event);
            if (event.cancelled) {
                InvWalkControllerInputAdapter.drain();
            }
        }
    }

    public static void preRender() {
        if (modules != null) {
            RotationService.prepareMouse(modules.context());
            Module module = modules.find("No Hurt Cam");
            if (module != null && module.isEnabled()) {
                ((NoHurtCamModule)module).applyPreRender(modules.context());
            }
        }
    }

    static {
        combat = new TargetCombatStatus();
    }
}

