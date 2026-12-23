package com.aimyard.game;

import org.lwjgl.egl.*;
import org.lwjgl.opengles.GLES;
import org.lwjgl.opengles.GLES30;
import org.lwjgl.system.MemoryStack;

import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.*;
import java.nio.file.*;

/** Runs a recorded draw stream through the real GlEngine on a PC driver and saves the last picture.
 *  usage: Replay stream.txt out.png   (one "words text" line per glSubmit call) */
public class Replay {
    public static void main(String[] x) throws Exception {
        final int[] size = { 16, 16 };
        long dpy, ctx; long[] surf = { 0 }; PointerBuffer2 cfg = new PointerBuffer2();
        try (MemoryStack st = MemoryStack.stackPush()) {
            dpy = EGL10.eglGetDisplay(0);
            IntBuffer a = st.mallocInt(1), b = st.mallocInt(1);
            if (!EGL10.eglInitialize(dpy, a, b)) throw new Error("eglInitialize");
            EGL.createDisplayCapabilities(dpy, a.get(0), b.get(0));
            EGL12.eglBindAPI(EGL12.EGL_OPENGL_ES_API);
            org.lwjgl.PointerBuffer c = st.mallocPointer(1);
            EGL10.eglChooseConfig(dpy, st.ints(EGL10.EGL_RED_SIZE, 8, EGL10.EGL_GREEN_SIZE, 8, EGL10.EGL_BLUE_SIZE, 8, EGL10.EGL_DEPTH_SIZE, 24, EGL10.EGL_SURFACE_TYPE, EGL10.EGL_PBUFFER_BIT, EGL12.EGL_RENDERABLE_TYPE, 0x40, EGL10.EGL_NONE), c, a);
            if (a.get(0) == 0) throw new Error("no config");
            cfg.v = c.get(0);
            ctx = EGL10.eglCreateContext(dpy, cfg.v, 0, st.ints(EGL13.EGL_CONTEXT_CLIENT_VERSION, 3, EGL10.EGL_NONE));
        }
        String[] lines = Files.readAllLines(Paths.get(x[0])).toArray(new String[0]);
        // the window size is announced at the end of a frame: look ahead so that the last frame has the right one
        for (String l : lines) { int k = l.indexOf(' '), n = Integer.parseInt(l.substring(0, k)); int[] w = new int[n]; byte[] r = l.substring(k + 1).getBytes("US-ASCII");
            if (GlEngine.decode(r, r.length, w, n) != n) throw new Error("decode"); for (int p = 0; p < n; p += w[p] >>> 8) if ((w[p] & 255) == 2) { size[0] = w[p + 1]; size[1] = w[p + 2]; } }
        try (MemoryStack st = MemoryStack.stackPush()) { surf[0] = EGL10.eglCreatePbufferSurface(dpy, cfg.v, st.ints(EGL10.EGL_WIDTH, size[0], EGL10.EGL_HEIGHT, size[1], EGL10.EGL_NONE)); }
        if (!EGL10.eglMakeCurrent(dpy, surf[0], surf[0], ctx)) throw new Error("makeCurrent");
        GLES.createCapabilities();
        System.out.println(GLES30.glGetString(GLES30.GL_RENDERER) + " " + GLES30.glGetString(GLES30.GL_VERSION) + " " + size[0] + "x" + size[1]);
        final int[] ends = { 0 }, errs = { 0 };
        final ByteBuffer px = ByteBuffer.allocateDirect(size[0] * size[1] * 4);
        GlEngine e = new GlEngine(new GlEngine.Host() {
            public void size(int w, int h) { }
            public void endFrame(boolean p) { ends[0]++; int g = GLES30.glGetError(); if (g != 0) { errs[0]++; if (errs[0] < 4) System.out.println("GL error 0x" + Integer.toHexString(g) + " in frame " + ends[0]); }
                GLES30.glReadPixels(0, 0, size[0], size[1], GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, px); }
        });
        long t0 = System.nanoTime(), dec = 0; int words = 0;
        for (String l : lines) { int k = l.indexOf(' '), n = Integer.parseInt(l.substring(0, k)); byte[] r = l.substring(k + 1).getBytes("US-ASCII"); int[] w = new int[n]; long t = System.nanoTime(); GlEngine.decode(r, r.length, w, n); dec += System.nanoTime() - t; words += n; e.run(w, n); if (e.error() != null) throw new Error(e.error()); }
        System.out.println("frames " + ends[0] + "  draws " + e.draws + "  GL errors " + errs[0] + "  words " + words + "  decode ms " + dec / 1000000);
        BufferedImage im = new BufferedImage(size[0], size[1], BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < size[1]; y++) for (int i = 0; i < size[0]; i++) { int o = ((size[1] - 1 - y) * size[0] + i) * 4; im.setRGB(i, y, (px.get(o) & 255) << 16 | (px.get(o + 1) & 255) << 8 | px.get(o + 2) & 255); }
        javax.imageio.ImageIO.write(im, "png", new File(x[1]));
    }
    static class PointerBuffer2 { long v; }
}
