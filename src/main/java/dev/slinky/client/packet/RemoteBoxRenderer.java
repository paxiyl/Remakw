package dev.slinky.client.packet;

import dev.slinky.client.SemanticEvent;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.setting.ColorSetting;
import net.minecraft.util.Vec3;
import org.lwjgl.opengl.GL11;

public final class RemoteBoxRenderer {
    private static final int[] FILLED = new int[]{3, 7, 1, 5, 4, 7, 6, 3, 2, 1, 0, 4, 2, 6};
    private static final int[] WIRE = new int[]{0, 1, 1, 5, 5, 4, 4, 0, 2, 3, 3, 7, 7, 6, 6, 2, 0, 2, 1, 3, 4, 6, 5, 7};

    private RemoteBoxRenderer() {
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    public static void draw(SemanticEvent e, Vec3 previous, Vec3 current, float previousYaw, float currentYaw, boolean rotate, boolean filled, float lineWidth, ColorSetting.Value color) {
        Vec3 position = RotationMath.interpolate(previous, current, e.timerRenderPartialTicks);
        GL11.glPushAttrib((int)1048575);
        GL11.glPushMatrix();
        try {
            GL11.glDisable((int)3553);
            GL11.glDisable((int)2896);
            GL11.glEnable((int)3042);
            GL11.glBlendFunc((int)770, (int)771);
            GL11.glLineWidth((float)lineWidth);
            GL11.glTranslatef((float)((float)(position.field_72450_a - e.cameraX)), (float)((float)(position.field_72448_b - e.cameraY + 1.0)), (float)((float)(position.field_72449_c - e.cameraZ)));
            GL11.glScalef((float)0.3f, (float)1.0f, (float)0.3f);
            if (rotate) {
                GL11.glRotatef((float)(180.0f - ((currentYaw - previousYaw) * e.timerRenderPartialTicks + previousYaw)), (float)0.0f, (float)1.0f, (float)0.0f);
            }
            if (filled) {
                GL11.glColor4f((float)color.red, (float)color.green, (float)color.blue, (float)0.4f);
                RemoteBoxRenderer.vertices(5, FILLED);
            }
            GL11.glColor3f((float)color.red, (float)color.green, (float)color.blue);
            RemoteBoxRenderer.vertices(1, WIRE);
        }
        finally {
            GL11.glPopMatrix();
            GL11.glPopAttrib();
        }
    }

    private static void vertices(int mode, int[] indices) {
        GL11.glBegin((int)mode);
        for (int i : indices) {
            GL11.glVertex3f((float)((i & 4) == 0 ? -1.0f : 1.0f), (float)((i & 2) == 0 ? -1.0f : 1.0f), (float)((i & 1) == 0 ? -1.0f : 1.0f));
        }
        GL11.glEnd();
    }
}

