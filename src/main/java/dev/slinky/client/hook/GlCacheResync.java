package dev.slinky.client.hook;

import java.nio.Buffer;
import java.nio.ByteBuffer;
import java.nio.FloatBuffer;
import net.minecraft.client.renderer.GlStateManager;
import org.lwjgl.BufferUtils;
import org.lwjgl.opengl.GL11;

final class GlCacheResync {
    private static final ByteBuffer MASK = BufferUtils.createByteBuffer((int)16);
    private static final FloatBuffer COLOR = BufferUtils.createFloatBuffer((int)16);
    private static final int BLEND_DST_RGB = 32968;
    private static final int BLEND_SRC_RGB = 32969;
    private static final int BLEND_DST_ALPHA = 32970;
    private static final int BLEND_SRC_ALPHA = 32971;
    private static int spareTexture;

    private GlCacheResync() {
    }

    static void run() {
        GlCacheResync.flag(3042, GlStateManager::func_179147_l, GlStateManager::func_179084_k);
        GlCacheResync.flag(3553, GlStateManager::func_179098_w, GlStateManager::func_179090_x);
        GlCacheResync.flag(3008, GlStateManager::func_179141_d, GlStateManager::func_179118_c);
        GlCacheResync.flag(2929, GlStateManager::func_179126_j, GlStateManager::func_179097_i);
        GlCacheResync.flag(2884, GlStateManager::func_179089_o, GlStateManager::func_179129_p);
        GlCacheResync.flag(2896, GlStateManager::func_179145_e, GlStateManager::func_179140_f);
        int src = GL11.glGetInteger((int)32969);
        int dst = GL11.glGetInteger((int)32968);
        int srcAlpha = GL11.glGetInteger((int)32971);
        int dstAlpha = GL11.glGetInteger((int)32970);
        GlStateManager.func_179120_a((int)GlCacheResync.other(src), (int)GlCacheResync.other(dst), (int)GlCacheResync.other(srcAlpha), (int)GlCacheResync.other(dstAlpha));
        GlStateManager.func_179120_a((int)src, (int)dst, (int)srcAlpha, (int)dstAlpha);
        ((Buffer)MASK).clear();
        GL11.glGetBoolean((int)3107, (ByteBuffer)MASK);
        boolean r = MASK.get(0) != 0;
        boolean g = MASK.get(1) != 0;
        boolean b = MASK.get(2) != 0;
        boolean a = MASK.get(3) != 0;
        GlStateManager.func_179135_a((!r ? 1 : 0) != 0, (!g ? 1 : 0) != 0, (!b ? 1 : 0) != 0, (!a ? 1 : 0) != 0);
        GlStateManager.func_179135_a((boolean)r, (boolean)g, (boolean)b, (boolean)a);
        boolean depthMask = GL11.glGetBoolean((int)2930);
        GlStateManager.func_179132_a((!depthMask ? 1 : 0) != 0);
        GlStateManager.func_179132_a((boolean)depthMask);
        int shade = GL11.glGetInteger((int)2900);
        GlStateManager.func_179103_j((int)(shade == 7424 ? 7425 : 7424));
        GlStateManager.func_179103_j((int)shade);
        ((Buffer)COLOR).clear();
        GL11.glGetFloat((int)2816, (FloatBuffer)COLOR);
        GlStateManager.func_179117_G();
        GlStateManager.func_179131_c((float)COLOR.get(0), (float)COLOR.get(1), (float)COLOR.get(2), (float)COLOR.get(3));
        int bound = GL11.glGetInteger((int)32873);
        if (bound == 0 && spareTexture == 0) {
            spareTexture = GL11.glGenTextures();
        }
        GlStateManager.func_179144_i((int)(bound == 0 ? spareTexture : 0));
        GlStateManager.func_179144_i((int)bound);
    }

    private static void flag(int capability, Runnable enable, Runnable disable) {
        if (GL11.glIsEnabled((int)capability)) {
            disable.run();
            enable.run();
        } else {
            enable.run();
            disable.run();
        }
    }

    private static int other(int factor) {
        return factor == 0 ? 1 : 0;
    }
}

