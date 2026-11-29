package dev.slinky.client.hook;

import dev.slinky.client.ClientContext;
import dev.slinky.client.MinecraftFields;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.hook.ForgeUiSurface;
import dev.slinky.client.hook.GlStateScope;
import dev.slinky.client.hook.UiFrameDriver;
import dev.slinky.client.render.RenderAccess;
import dev.slinky.client.render.RenderEventPayload;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.impl.ChamsModule;
import dev.slinky.module.impl.GuiModule;
import dev.slinky.module.impl.NameTagsModule;
import java.util.ArrayDeque;
import net.minecraft.block.Block;
import net.minecraft.block.state.IBlockState;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.GlStateManager;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityLivingBase;
import net.minecraft.util.BlockPos;
import net.minecraft.world.World;
import org.lwjgl.opengl.GL11;

public strictfp final class RenderHooks {
    private static ModuleManager modules;
    private static ForgeUiSurface uiSurface;
    private static UiFrameDriver uiFrames;
    private static final ArrayDeque<Boolean> livingRenders;

    private RenderHooks() {
    }

    public static void install(ModuleManager manager) {
        if (manager != null && modules != manager) {
            if (uiSurface != null) {
                RenderHooks.clear();
            }
            livingRenders.clear();
        }
        modules = manager;
        uiFrames = new UiFrameDriver(-1.0, 0, false, true);
    }

    public static void beforeDisplay() {
        if (modules != null) {
            RenderHooks.initializeGuiBinding(modules);
            if (RenderHooks.hasListeners(10)) {
                Module gui;
                Minecraft game = modules.context().minecraft();
                if (uiSurface == null) {
                    uiSurface = new ForgeUiSurface(modules);
                }
                double scale = (gui = modules.find("gui")) != null && gui.findSetting("scale").isConfigured() ? (double)((GuiModule)gui).scale() : 1.0;
                uiFrames.frame(uiSurface, game.field_71443_c, game.field_71440_d, scale, RenderAccess.now());
            }
        }
    }

    public static void initializeGuiBinding(ModuleManager manager) {
        Module gui = manager.find("GUI");
        if (gui != null && gui.getBinding() == 0) {
            manager.setBinding(gui, 99);
        }
    }

    public static boolean hasListeners(int type) {
        if (modules == null) {
            return false;
        }
        for (Module module : modules.all()) {
            if (!module.isEnabled() || !module.listens(type)) continue;
            return true;
        }
        return false;
    }

    public static double canvasScale() {
        return uiSurface == null ? 1.0 : uiSurface.canvasScale();
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    public static void clearWorld(int mask) {
        ClientContext context;
        Minecraft game;
        Entity view;
        if (mask == 256 && modules != null && modules.context().ready() && (RenderHooks.hasListeners(6) || RenderHooks.hasListeners(7) || dev.slinky.script.ScriptManager.events != null) && (view = (game = (context = modules.context()).minecraft()).func_175606_aa()) != null) {
            float partial = MinecraftFields.timer((Minecraft)game).field_74281_c;
            SemanticEvent world = RenderHooks.worldEvent(6, view, partial, game.field_71443_c, game.field_71440_d);
            GlStateScope state = GlStateScope.open();
            int previousMatrix = GL11.glGetInteger((int)2976);
            GL11.glMatrixMode((int)5889);
            GL11.glPushMatrix();
            GL11.glMatrixMode((int)5888);
            GL11.glPushMatrix();
            try {
                GlStateManager.func_179097_i();
                GlStateManager.func_179090_x();
                GlStateManager.func_179140_f();
                GlStateManager.func_179147_l();
                GlStateManager.func_179112_b((int)770, (int)771);
                GL11.glEnable((int)2848);
                if (RenderHooks.hasListeners(6)) {
                    modules.dispatch(world);
                }
                if (dev.slinky.script.ScriptManager.events != null) {
                    dev.slinky.script.ScriptHooks.renderWorld(partial);
                }
                if (RenderHooks.hasListeners(7)) {
                    RenderAccess.captureWorldProjection();
                    GL11.glMatrixMode((int)5889);
                    GL11.glLoadIdentity();
                    GL11.glOrtho((double)0.0, (double)game.field_71443_c, (double)game.field_71440_d, (double)0.0, (double)-3000.0, (double)3000.0);
                    GL11.glMatrixMode((int)5888);
                    GL11.glLoadIdentity();
                    modules.dispatch(RenderHooks.worldEvent(7, view, partial, game.field_71443_c, game.field_71440_d));
                }
            }
            finally {
                GL11.glMatrixMode((int)5888);
                GL11.glPopMatrix();
                GL11.glMatrixMode((int)5889);
                GL11.glPopMatrix();
                GL11.glMatrixMode((int)previousMatrix);
                state.close();
            }
        }
        GlStateManager.func_179086_m((int)mask);
    }

    public static SemanticEvent worldEvent(int type, Entity view, float partial, int width, int height) {
        SemanticEvent event = new SemanticEvent(type);
        double fraction = partial;
        event.cameraX = fraction * (view.field_70165_t - view.field_70169_q) + view.field_70169_q;
        event.cameraY = fraction * (view.field_70163_u - view.field_70167_r) + view.field_70167_r;
        event.cameraZ = (view.field_70161_v - view.field_70166_s) * fraction + view.field_70166_s;
        event.timerRenderPartialTicks = partial;
        event.renderWidth = width;
        event.renderHeight = height;
        return event;
    }

    public static boolean suppressVanillaName(Entity entity) {
        Module module = modules == null ? null : modules.find("name_tags");
        return module instanceof NameTagsModule && ((NameTagsModule)module).suppressVanilla(entity);
    }

    public static void beginLiving(EntityLivingBase entity) {
        Module module = modules == null ? null : modules.find("chams");
        livingRenders.push(module instanceof ChamsModule && ((ChamsModule)module).begin((Entity)entity));
    }

    public static void endLiving() {
        Module module;
        Boolean selected = livingRenders.poll();
        Module module2 = module = modules == null ? null : modules.find("chams");
        if (selected != null && module instanceof ChamsModule) {
            ((ChamsModule)module).end(selected);
        }
    }

    public static void beforeSetBlock(World world, BlockPos position, IBlockState state) {
        RenderHooks.blockEvent(world, 2, position.func_177958_n(), position.func_177956_o(), position.func_177952_p(), Block.func_149682_b((Block)state.func_177230_c()));
    }

    public static void afterUnloadChunk(int x, int z) {
        RenderHooks.blockEvent(RenderHooks.localWorld(), 0, x, 0, z, 0);
    }

    public static void afterInvalidate(World world, int firstX, int firstZ) {
        RenderHooks.blockEvent(world, 1, firstX >> 4, 0, firstZ >> 4, 0);
    }

    private static World localWorld() {
        return modules == null ? null : modules.context().world();
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    private static void blockEvent(World world, int kind, int x, int y, int z, int identifier) {
        if (modules != null) {
            SemanticEvent event = new SemanticEvent(20);
            RenderEventPayload payload = RenderEventPayload.attach(event);
            payload.regionKind = kind;
            payload.world = world;
            payload.x = x;
            payload.y = y;
            payload.z = z;
            payload.blockId = identifier;
            try {
                modules.dispatch(event);
            }
            finally {
                RenderEventPayload.detach(event);
            }
        }
    }

    public static void clear() {
        try {
            if (uiSurface != null) {
                uiSurface.close();
            }
        }
        finally {
            uiSurface = null;
            uiFrames = new UiFrameDriver(-1.0, 0, false, true);
            RenderAccess.clearProjection();
        }
    }

    static {
        livingRenders = new ArrayDeque();
    }

    public static interface GuiFrame {
        public void drawRecoveredFrame(float var1);
    }
}

