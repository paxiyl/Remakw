package dev.slinky.client.hook;

import dev.slinky.client.MinecraftFields;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.hook.GlStateScope;
import dev.slinky.client.hook.RenderHooks;
import dev.slinky.client.hook.UiFrameDriver;
import dev.slinky.client.render.RenderEventPayload;
import dev.slinky.module.ModuleManager;
import java.nio.ByteBuffer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.GlStateManager;
import net.minecraft.client.renderer.OpenGlHelper;
import net.minecraft.client.renderer.texture.TextureUtil;
import org.lwjgl.LWJGLException;
import org.lwjgl.opengl.Display;
import org.lwjgl.opengl.GL11;

final class ForgeUiSurface
implements UiFrameDriver.Surface {
    private static final int GL_FRAMEBUFFER_BINDING = 36006;
    private final ModuleManager modules;
    private int framebuffer = -1;
    private int texture = -1;
    private int width;
    private int height;
    private int previousMatrix;
    private int previousFramebuffer;
    private boolean drawing;
    private boolean direct;
    private double previousDirectDraw = -1.0;
    private double canvasScale;
    private GlStateScope state;
    private boolean projectionPushed;
    private boolean modelPushed;

    ForgeUiSurface(ModuleManager modules) {
        this.modules = modules;
    }

    @Override
    public boolean resize(int width, int height) {
        boolean sameSize;
        boolean bl = sameSize = this.width == width && this.height == height;
        if (!sameSize || this.framebuffer == -1 && !this.direct) {
            this.width = width;
            this.height = height;
            this.deleteBuffer();
            this.direct = !OpenGlHelper.field_148823_f || !this.createBuffer();
            this.previousDirectDraw = -1.0;
            return true;
        }
        return false;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    private boolean createBuffer() {
        int previous = GL11.glGetInteger((int)36006);
        boolean complete = false;
        try (GlStateScope allocation = GlStateScope.open();){
            this.texture = TextureUtil.func_110996_a();
            GlStateManager.func_179144_i((int)this.texture);
            GL11.glTexParameteri((int)3553, (int)10241, (int)9728);
            GL11.glTexParameteri((int)3553, (int)10240, (int)9728);
            GL11.glTexParameteri((int)3553, (int)10242, (int)10496);
            GL11.glTexParameteri((int)3553, (int)10243, (int)10496);
            GL11.glTexImage2D((int)3553, (int)0, (int)32856, (int)this.width, (int)this.height, (int)0, (int)6408, (int)5121, (ByteBuffer)null);
            this.framebuffer = OpenGlHelper.func_153165_e();
            OpenGlHelper.func_153171_g((int)OpenGlHelper.field_153198_e, (int)this.framebuffer);
            OpenGlHelper.func_153188_a((int)OpenGlHelper.field_153198_e, (int)OpenGlHelper.field_153200_g, (int)3553, (int)this.texture, (int)0);
            boolean bl = complete = OpenGlHelper.func_153167_i((int)OpenGlHelper.field_153198_e) == OpenGlHelper.field_153202_i;
            if (complete) {
                this.clearBuffer();
            }
        }
        finally {
            OpenGlHelper.func_153171_g((int)OpenGlHelper.field_153198_e, (int)previous);
            if (!complete) {
                this.deleteBuffer();
            }
        }
        return complete;
    }

    private void clearBuffer() {
        GL11.glViewport((int)0, (int)0, (int)this.width, (int)this.height);
        GL11.glClearColor((float)0.0f, (float)0.0f, (float)0.0f, (float)0.0f);
        GL11.glClear((int)16384);
    }

    @Override
    public void scale(double value) {
        this.canvasScale = value;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    @Override
    public int update(float elapsed) {
        int var4;
        SemanticEvent event = new SemanticEvent(9);
        event.elapsedSeconds = elapsed;
        RenderEventPayload payload = RenderEventPayload.attach(event);
        try {
            this.modules.dispatch(event);
            var4 = payload.redrawFlags;
        }
        finally {
            RenderEventPayload.detach(event);
        }
        return var4;
    }

    @Override
    public void begin(double now) {
        if (!this.direct) {
            this.open(true);
        }
    }

    private void open(boolean offscreen) {
        this.previousMatrix = GL11.glGetInteger((int)2976);
        this.previousFramebuffer = GL11.glGetInteger((int)36006);
        this.state = GlStateScope.open();
        this.drawing = true;
        try {
            GL11.glMatrixMode((int)5889);
            GL11.glPushMatrix();
            this.projectionPushed = true;
            GL11.glLoadIdentity();
            GL11.glOrtho((double)0.0, (double)this.width, (double)this.height, (double)0.0, (double)-3000.0, (double)3000.0);
            GL11.glMatrixMode((int)5888);
            GL11.glPushMatrix();
            this.modelPushed = true;
            GL11.glLoadIdentity();
            if (offscreen) {
                OpenGlHelper.func_153171_g((int)OpenGlHelper.field_153198_e, (int)this.framebuffer);
                this.clearBuffer();
            }
            GlStateManager.func_179097_i();
        }
        catch (Error | RuntimeException var5) {
            try {
                this.end();
            }
            catch (Error | RuntimeException var4) {
                var5.addSuppressed(var4);
            }
            throw var5;
        }
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    @Override
    public void draw(float elapsed) {
        if (this.drawing) {
            Minecraft game = this.modules.context().minecraft();
            SemanticEvent event = new SemanticEvent(10);
            event.elapsedSeconds = elapsed;
            event.renderWidth = this.width;
            event.renderHeight = this.height;
            event.timerRenderPartialTicks = MinecraftFields.timer((Minecraft)game).field_74281_c;
            RenderEventPayload payload = RenderEventPayload.attach(event);
            if (game.field_71462_r instanceof RenderHooks.GuiFrame) {
                RenderHooks.GuiFrame screen = (RenderHooks.GuiFrame)game.field_71462_r;
                payload.guiDraw = () -> screen.drawRecoveredFrame(event.timerRenderPartialTicks);
            }
            try {
                this.modules.dispatch(event);
            }
            finally {
                RenderEventPayload.detach(event);
            }
        }
    }

    @Override
    public void end() {
        if (this.drawing) {
            this.drawing = false;
            try {
                OpenGlHelper.func_153171_g((int)OpenGlHelper.field_153198_e, (int)this.previousFramebuffer);
                if (this.modelPushed) {
                    GL11.glMatrixMode((int)5888);
                    GL11.glPopMatrix();
                }
                if (this.projectionPushed) {
                    GL11.glMatrixMode((int)5889);
                    GL11.glPopMatrix();
                }
                GL11.glMatrixMode((int)this.previousMatrix);
            }
            finally {
                this.projectionPushed = false;
                this.modelPushed = false;
                try {
                    this.state.close();
                }
                finally {
                    this.state = null;
                }
            }
        }
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    @Override
    public void present(double now) {
        if (this.direct) {
            this.presentDirect(now);
        } else {
            int mode = GL11.glGetInteger((int)2976);
            try (GlStateScope presentation = GlStateScope.open();){
                GL11.glMatrixMode((int)5889);
                GL11.glPushMatrix();
                GL11.glLoadIdentity();
                GL11.glOrtho((double)0.0, (double)this.width, (double)this.height, (double)0.0, (double)1000.0, (double)3000.0);
                GL11.glMatrixMode((int)5888);
                GL11.glPushMatrix();
                GL11.glLoadIdentity();
                GL11.glTranslatef((float)0.0f, (float)0.0f, (float)-2000.0f);
                try {
                    GlStateManager.func_179135_a((boolean)true, (boolean)true, (boolean)true, (boolean)false);
                    GlStateManager.func_179097_i();
                    GlStateManager.func_179132_a((boolean)false);
                    GlStateManager.func_179140_f();
                    GlStateManager.func_179118_c();
                    GlStateManager.func_179098_w();
                    GlStateManager.func_179147_l();
                    GlStateManager.func_179120_a((int)1, (int)771, (int)1, (int)771);
                    GlStateManager.func_179131_c((float)1.0f, (float)1.0f, (float)1.0f, (float)1.0f);
                    GlStateManager.func_179144_i((int)this.texture);
                    GL11.glViewport((int)0, (int)0, (int)this.width, (int)this.height);
                    GL11.glBegin((int)7);
                    GL11.glTexCoord2f((float)0.0f, (float)0.0f);
                    GL11.glVertex3f((float)0.0f, (float)this.height, (float)0.0f);
                    GL11.glTexCoord2f((float)1.0f, (float)0.0f);
                    GL11.glVertex3f((float)this.width, (float)this.height, (float)0.0f);
                    GL11.glTexCoord2f((float)1.0f, (float)1.0f);
                    GL11.glVertex3f((float)this.width, (float)0.0f, (float)0.0f);
                    GL11.glTexCoord2f((float)0.0f, (float)1.0f);
                    GL11.glVertex3f((float)0.0f, (float)0.0f, (float)0.0f);
                    GL11.glEnd();
                }
                finally {
                    GL11.glMatrixMode((int)5888);
                    GL11.glPopMatrix();
                    GL11.glMatrixMode((int)5889);
                    GL11.glPopMatrix();
                    GL11.glMatrixMode((int)mode);
                }
            }
        }
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    private void presentDirect(double now) {
        float elapsed = this.previousDirectDraw < 0.0 ? 0.0f : (float)(now - this.previousDirectDraw);
        this.previousDirectDraw = now;
        this.open(false);
        try {
            this.draw(elapsed);
        }
        finally {
            this.end();
        }
    }

    private void deleteBuffer() {
        try {
            if (this.framebuffer != -1) {
                OpenGlHelper.func_153174_h((int)this.framebuffer);
            }
        }
        finally {
            this.framebuffer = -1;
            try {
                if (this.texture != -1) {
                    TextureUtil.func_147942_a((int)this.texture);
                }
            }
            finally {
                this.texture = -1;
            }
        }
    }

    public double canvasScale() {
        return this.canvasScale;
    }

    void close() {
        this.end();
        if (this.framebuffer != -1 || this.texture != -1) {
            try {
                if (Display.isCreated() && Display.isCurrent()) {
                    this.deleteBuffer();
                }
            }
            catch (LWJGLException var5) {
                throw new IllegalStateException("Could not release the canvas framebuffer", var5);
            }
            finally {
                this.texture = -1;
                this.framebuffer = -1;
            }
        }
    }
}

