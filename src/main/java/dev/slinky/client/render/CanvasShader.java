package dev.slinky.client.render;

import dev.slinky.client.render.GuiCanvasState;
import java.util.List;
import org.lwjgl.opengl.GL11;
import org.lwjgl.opengl.GL20;
import org.lwjgl.opengl.GLContext;

final class CanvasShader {
    private static final String VERTEX = "#version 110\nvarying vec2 position;\nvarying vec2 coverage;\nvoid main() {\n    position = gl_Vertex.xy;\n    coverage = gl_MultiTexCoord0.xy;\n    gl_Position = gl_ModelViewProjectionMatrix * gl_Vertex;\n}\n";
    private static final String FRAGMENT = "#version 110\nuniform vec4 inner;\nuniform vec4 outer;\nuniform vec3 paintX;\nuniform vec3 paintY;\nuniform vec2 extent;\nuniform float radius;\nuniform float feather;\nuniform float strokeMultiplier;\nuniform float fringe;\nvarying vec2 position;\nvarying vec2 coverage;\nvoid main() {\n    float mask = 1.0;\n    if (fringe > 0.5)\n        mask = clamp((1.0 - abs(coverage.x * 2.0 - 1.0)) * strokeMultiplier, 0.0, 1.0) * min(1.0, coverage.y);\n    float amount = 0.0;\n    if (feather != 0.0) {\n        vec2 p = vec2(dot(paintX, vec3(position, 1.0)), dot(paintY, vec3(position, 1.0)));\n        vec2 d = abs(p) - extent + vec2(radius);\n        float distance = min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - radius;\n        amount = clamp((distance + feather * 0.5) / feather, 0.0, 1.0);\n    }\n    vec4 color = mix(inner, outer, amount);\n    gl_FragColor = vec4(color.rgb, color.a * mask);\n}\n";
    private static boolean tried;
    private static int program;
    private static int innerLocation;
    private static int outerLocation;
    private static int paintXLocation;
    private static int paintYLocation;
    private static int extentLocation;
    private static int radiusLocation;
    private static int featherLocation;
    private static int multiplierLocation;
    private static int fringeLocation;

    private CanvasShader() {
    }

    static boolean available() {
        if (!tried) {
            tried = true;
            try {
                if (GLContext.getCapabilities().OpenGL20) {
                    program = CanvasShader.link();
                }
            }
            catch (LinkageError | RuntimeException var1) {
                program = 0;
            }
        }
        return program != 0;
    }

    static void reset() {
        tried = false;
        program = 0;
    }

    private static int compile(int type, String source) {
        int shader = GL20.glCreateShader((int)type);
        GL20.glShaderSource((int)shader, (CharSequence)source);
        GL20.glCompileShader((int)shader);
        if (GL20.glGetShaderi((int)shader, (int)35713) == 0) {
            GL20.glDeleteShader((int)shader);
            throw new IllegalStateException("canvas shader did not compile");
        }
        return shader;
    }

    private static int link() {
        int vertex = CanvasShader.compile(35633, VERTEX);
        int fragment = CanvasShader.compile(35632, FRAGMENT);
        int linked = GL20.glCreateProgram();
        GL20.glAttachShader((int)linked, (int)vertex);
        GL20.glAttachShader((int)linked, (int)fragment);
        GL20.glLinkProgram((int)linked);
        GL20.glDeleteShader((int)vertex);
        GL20.glDeleteShader((int)fragment);
        if (GL20.glGetProgrami((int)linked, (int)35714) == 0) {
            GL20.glDeleteProgram((int)linked);
            throw new IllegalStateException("canvas shader did not link");
        }
        innerLocation = GL20.glGetUniformLocation((int)linked, (CharSequence)"inner");
        outerLocation = GL20.glGetUniformLocation((int)linked, (CharSequence)"outer");
        paintXLocation = GL20.glGetUniformLocation((int)linked, (CharSequence)"paintX");
        paintYLocation = GL20.glGetUniformLocation((int)linked, (CharSequence)"paintY");
        extentLocation = GL20.glGetUniformLocation((int)linked, (CharSequence)"extent");
        radiusLocation = GL20.glGetUniformLocation((int)linked, (CharSequence)"radius");
        featherLocation = GL20.glGetUniformLocation((int)linked, (CharSequence)"feather");
        multiplierLocation = GL20.glGetUniformLocation((int)linked, (CharSequence)"strokeMultiplier");
        fringeLocation = GL20.glGetUniformLocation((int)linked, (CharSequence)"fringe");
        return linked;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    static void draw(int mode, List<float[]> vertices, GuiCanvasState.Paint paint, float multiplier, boolean fringe) {
        int previous = GL11.glGetInteger((int)35725);
        GL20.glUseProgram((int)program);
        try {
            float[] m = paint.transform;
            float determinant = m[0] * m[3] - m[1] * m[2];
            float feather = paint.feather;
            if (determinant == 0.0f) {
                feather = 0.0f;
            } else {
                GL20.glUniform3f((int)paintXLocation, (float)(m[3] / determinant), (float)(-m[2] / determinant), (float)((m[2] * m[5] - m[3] * m[4]) / determinant));
                GL20.glUniform3f((int)paintYLocation, (float)(-m[1] / determinant), (float)(m[0] / determinant), (float)((m[1] * m[4] - m[0] * m[5]) / determinant));
            }
            GL20.glUniform4f((int)innerLocation, (float)paint.inner[0], (float)paint.inner[1], (float)paint.inner[2], (float)paint.inner[3]);
            GL20.glUniform4f((int)outerLocation, (float)paint.outer[0], (float)paint.outer[1], (float)paint.outer[2], (float)paint.outer[3]);
            GL20.glUniform2f((int)extentLocation, (float)paint.extent[0], (float)paint.extent[1]);
            GL20.glUniform1f((int)radiusLocation, (float)paint.radius);
            GL20.glUniform1f((int)featherLocation, (float)feather);
            GL20.glUniform1f((int)multiplierLocation, (float)multiplier);
            GL20.glUniform1f((int)fringeLocation, (float)(fringe ? 1.0f : 0.0f));
            GL11.glBegin((int)mode);
            try {
                for (float[] vertex : vertices) {
                    GL11.glTexCoord2f((float)(vertex.length > 2 ? vertex[2] : 0.5f), (float)(vertex.length > 3 ? vertex[3] : 1.0f));
                    GL11.glVertex2f((float)vertex[0], (float)vertex[1]);
                }
            }
            finally {
                GL11.glEnd();
            }
        }
        finally {
            GL20.glUseProgram((int)previous);
        }
    }
}

