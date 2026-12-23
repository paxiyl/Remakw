package com.aimyard.game;

import android.content.Context;
import android.opengl.EGL14;
import android.opengl.EGLConfig;
import android.opengl.EGLContext;
import android.opengl.EGLDisplay;
import android.opengl.EGLExt;
import android.opengl.EGLSurface;
import android.opengl.GLES30;
import android.os.SystemClock;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.view.Choreographer;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Native engine, window half: a surface behind the (transparent) WebView and the GPU
 * thread that owns it.
 *
 * Drawing is not tied to the display. The thread renders every frame it is given; when
 * the display is ready for a new picture (once per refresh) the frame that has just been
 * finished is shown, and frames in between are simply drawn over. eglSwapBuffers is
 * therefore never called more often than the display can take, which is what makes other
 * approaches wait. GPU fences keep the queue at two frames, so latency stays low.
 */
final class GlView extends SurfaceView implements SurfaceHolder.Callback, GlEngine.Host {
    private static final class Batch { String s; int n; }
    private int[] words = new int[1 << 16];
    private byte[] raw = new byte[1 << 16];

    private final ArrayBlockingQueue<Batch> ready = new ArrayBlockingQueue<>(1);
    private final ArrayBlockingQueue<Batch> free = new ArrayBlockingQueue<>(1);
    private final GlEngine engine = new GlEngine(this);
    private final float refreshHz;
    private final Runnable onHealthy;
    private volatile String error = null;
    private volatile boolean quit = false;
    private Thread thread;

    // surface hand-over between the UI thread and the GPU thread
    private final Object lock = new Object();
    private Surface surface = null;
    private volatile boolean surfaceChanged = false;
    private volatile int haveW = 0, haveH = 0;
    private int wantW = 0, wantH = 0;
    private long wantSince = 0;

    // display refresh counter
    private volatile long vsync = 0;
    private HandlerThread vsyncThread;

    GlView(Context c, float hz, Runnable healthy) {
        super(c);
        refreshHz = hz; onHealthy = healthy;
        free.add(new Batch());
        getHolder().addCallback(this);
        vsyncThread = new HandlerThread("aimyard-vsync"); vsyncThread.start();
        new Handler(vsyncThread.getLooper()).post(new Runnable() { @Override public void run() {
            final Choreographer ch = Choreographer.getInstance();
            ch.postFrameCallback(new Choreographer.FrameCallback() { @Override public void doFrame(long t) { vsync++; if (!quit) ch.postFrameCallback(this); } });
        } });
        thread = new Thread(new Runnable() { @Override public void run() { loop(); } }, "aimyard-gl");
        thread.setPriority(Thread.MAX_PRIORITY);
        thread.start();
    }

    // ------------------------------------------------------------------ from the game (bridge thread)
    /** Queues one piece of the stream. Waits while the piece before is still pending: that is the frame pacing. */
    String submit(String s, int words) {
        if (error != null) return "!" + error;
        try {
            Batch b = free.poll(30, TimeUnit.SECONDS);
            if (b == null) return "!" + (error == null ? error = "GPU thread stopped answering" : error);
            b.s = s; b.n = words;
            ready.put(b);
        } catch (InterruptedException e) { return "!interrupted"; }
        return error == null ? "" : "!" + error;
    }

    @SuppressWarnings("deprecation") // plain ASCII, this is the fast copy
    private void execute(String s, int n) {
        int len = s.length();
        if (raw.length < len) raw = new byte[len + len / 4];
        if (words.length < n) words = new int[n + n / 4];
        s.getBytes(0, len, raw, 0);
        int got = GlEngine.decode(raw, len, words, n);
        if (got != n) { error = "stream cut short: " + got + " of " + n; return; }
        engine.run(words, n);
        if (engine.error() != null) error = engine.error();
    }

    // ------------------------------------------------------------------ replay video: pictures go to the encoder instead of the screen
    private volatile VideoOut wantVideo = null, video = null;
    private volatile String videoError = null;
    private EGLSurface vwin = EGL14.EGL_NO_SURFACE;
    private VideoOut vwinOf = null; // whose window that is

    /** From the bridge thread, between two pictures: v = draw into this video, null = back to the screen. Waits until it is so. */
    String setVideo(VideoOut v) {
        videoError = null; wantVideo = v;
        long end = SystemClock.uptimeMillis() + 15000;
        synchronized (lock) { while (video != v && videoError == null && error == null && !quit && SystemClock.uptimeMillis() < end) try { lock.wait(20); } catch (InterruptedException e) { break; } }
        if (video == v) return "";
        wantVideo = null; return error != null ? error : videoError != null ? videoError : "the GPU thread is busy";
    }

    /** The encoder is done with v: its window can go. Not earlier, or the last pictures could be lost. */
    void dropVideo(VideoOut v) { drop = v; if (quit) { v.closeSurface(); drop = null; } }
    private volatile VideoOut drop = null;

    private void dropNow() {
        VideoOut v = drop; drop = null;
        if (vwin != EGL14.EGL_NO_SURFACE && (v == null || v == vwinOf)) { EGL14.eglDestroySurface(dpy, vwin); vwin = EGL14.EGL_NO_SURFACE; }
        if (v != null) v.closeSurface();
    }

    private void switchVideo() {
        VideoOut v = wantVideo; String bad = null;
        if (v != null) { EGL14.eglMakeCurrent(dpy, off, off, egl); if (drop != null && drop != vwinOf) dropNow(); dropNow(); vwinOf = v; }
        if (v != null) {
            // the game's own surface format first, then one the driver marks as fit for recording
            for (int i = 0; i < 2 && vwin == EGL14.EGL_NO_SURFACE; i++) {
                EGLConfig c = i == 0 ? config : recordable(); if (c == null) continue;
                VideoOut.log("surface " + describe(c));
                try { vwin = EGL14.eglCreateWindowSurface(dpy, c, v.surface(), new int[] { EGL14.EGL_NONE }, 0); } catch (RuntimeException e) { vwin = null; }
                if (vwin == null) vwin = EGL14.EGL_NO_SURFACE;
                if (vwin == EGL14.EGL_NO_SURFACE) VideoOut.log("no surface, EGL " + Integer.toHexString(EGL14.eglGetError()));
                if (vwin != EGL14.EGL_NO_SURFACE && !EGL14.eglMakeCurrent(dpy, vwin, vwin, egl)) { EGL14.eglDestroySurface(dpy, vwin); vwin = EGL14.EGL_NO_SURFACE; }
            }
            if (vwin == EGL14.EGL_NO_SURFACE) { bad = "the graphics driver cannot draw into the video encoder"; v = null; }
        }
        if (v == null) screen();
        synchronized (lock) { videoError = bad; if (bad != null) wantVideo = null; video = v; lock.notifyAll(); }
    }

    private int at(EGLConfig c, int what) { int[] v = new int[1]; return EGL14.eglGetConfigAttrib(dpy, c, what, v, 0) ? v[0] : 0; }
    private String describe(EGLConfig c) {
        return "rgba " + at(c, EGL14.EGL_RED_SIZE) + at(c, EGL14.EGL_GREEN_SIZE) + at(c, EGL14.EGL_BLUE_SIZE) + at(c, EGL14.EGL_ALPHA_SIZE) + " depth " + at(c, EGL14.EGL_DEPTH_SIZE) + " recordable " + at(c, RECORDABLE);
    }
    private static final int RECORDABLE = 0x3142; // EGL_RECORDABLE_ANDROID

    /** Exactly 8 bits per colour: drivers list 10 bit formats first, and video encoders refuse those. Best one of all, or null. */
    private EGLConfig plain() {
        int[] want = { EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_DEPTH_SIZE, 16,
            EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT | EGL14.EGL_PBUFFER_BIT, EGL14.EGL_RENDERABLE_TYPE, EGLExt.EGL_OPENGL_ES3_BIT_KHR, EGL14.EGL_NONE };
        EGLConfig[] all = new EGLConfig[256]; int[] n = new int[1];
        if (!EGL14.eglChooseConfig(dpy, want, 0, all, 0, all.length, n, 0)) return null;
        EGLConfig best = null; int top = -1;
        for (int i = 0; i < n[0]; i++) {
            EGLConfig c = all[i];
            if (at(c, EGL14.EGL_RED_SIZE) != 8 || at(c, EGL14.EGL_GREEN_SIZE) != 8 || at(c, EGL14.EGL_BLUE_SIZE) != 8 || at(c, EGL14.EGL_SAMPLES) > 0 || at(c, EGL14.EGL_CONFIG_CAVEAT) == EGL14.EGL_SLOW_CONFIG) continue;
            int score = (at(c, RECORDABLE) == 1 ? 8 : 0) + (at(c, EGL14.EGL_ALPHA_SIZE) == 8 ? 4 : 0) + (at(c, EGL14.EGL_DEPTH_SIZE) == 24 ? 2 : 0) + (at(c, EGL14.EGL_STENCIL_SIZE) == 0 ? 1 : 0);
            if (score > top) { top = score; best = c; }
        }
        return best;
    }

    private EGLConfig recordable() {
        int[] at = { EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_DEPTH_SIZE, 24, RECORDABLE, 1,
            EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT, EGL14.EGL_RENDERABLE_TYPE, EGLExt.EGL_OPENGL_ES3_BIT_KHR, EGL14.EGL_NONE };
        EGLConfig[] cf = new EGLConfig[1]; int[] n = new int[1];
        return EGL14.eglChooseConfig(dpy, at, 0, cf, 0, 1, n, 0) && n[0] > 0 ? cf[0] : null;
    }

    private void screen() {
        if (win != EGL14.EGL_NO_SURFACE && EGL14.eglMakeCurrent(dpy, win, win, egl)) EGL14.eglSwapInterval(dpy, 0);
        else EGL14.eglMakeCurrent(dpy, off, off, egl);
    }

    boolean healthy() { return error == null; }

    void stop() {
        quit = true; thread.interrupt(); vsyncThread.quitSafely();
        try { thread.join(500); } catch (InterruptedException e) { /* leaving anyway */ }
    }

    // ------------------------------------------------------------------ surface (UI thread)
    @Override public void surfaceCreated(SurfaceHolder h) {
        synchronized (lock) { surface = h.getSurface(); surfaceChanged = true; lock.notifyAll(); }
        if (Build.VERSION.SDK_INT >= 30) try { h.getSurface().setFrameRate(refreshHz, Surface.FRAME_RATE_COMPATIBILITY_DEFAULT); } catch (Throwable t) { /* only a hint */ }
    }
    @Override public void surfaceChanged(SurfaceHolder h, int f, int w, int hh) {
        synchronized (lock) { haveW = w; haveH = hh; surface = h.getSurface(); surfaceChanged = true; }
    }
    @Override public void surfaceDestroyed(SurfaceHolder h) {
        synchronized (lock) {
            surface = null; surfaceChanged = true;
            // the GPU thread must let go of the window before this returns
            long end = SystemClock.uptimeMillis() + 1000;
            while (surfaceChanged && !quit && SystemClock.uptimeMillis() < end) try { lock.wait(50); } catch (InterruptedException e) { break; }
        }
    }

    // ------------------------------------------------------------------ GPU thread
    private EGLDisplay dpy = EGL14.EGL_NO_DISPLAY;
    private EGLContext egl = EGL14.EGL_NO_CONTEXT;
    private EGLConfig config;
    private EGLSurface win = EGL14.EGL_NO_SURFACE, off = EGL14.EGL_NO_SURFACE;
    private long shownVsync = -1;
    private final long[] fences = new long[2];
    private int fenceI = 0;
    volatile int shown = 0;

    private boolean start() {
        dpy = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
        int[] v = new int[2];
        if (!EGL14.eglInitialize(dpy, v, 0, v, 1)) { error = "eglInitialize"; return false; }
        int[] at = { EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 0, EGL14.EGL_DEPTH_SIZE, 24, EGL14.EGL_STENCIL_SIZE, 0,
            EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT | EGL14.EGL_PBUFFER_BIT, EGL14.EGL_RENDERABLE_TYPE, EGLExt.EGL_OPENGL_ES3_BIT_KHR, EGL14.EGL_NONE };
        EGLConfig[] cf = new EGLConfig[1]; int[] n = new int[1];
        if (!EGL14.eglChooseConfig(dpy, at, 0, cf, 0, 1, n, 0) || n[0] == 0) { at[9] = 16; EGL14.eglChooseConfig(dpy, at, 0, cf, 0, 1, n, 0); }
        if (n[0] == 0) { error = "no EGL config"; return false; }
        config = plain();
        VideoOut.log("screen " + describe(config == null ? cf[0] : config) + ", listed first " + describe(cf[0]));
        if (config == null) config = cf[0];
        egl = EGL14.eglCreateContext(dpy, config, EGL14.EGL_NO_CONTEXT, new int[] { EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE }, 0);
        off = EGL14.eglCreatePbufferSurface(dpy, config, new int[] { EGL14.EGL_WIDTH, 16, EGL14.EGL_HEIGHT, 16, EGL14.EGL_NONE }, 0);
        if (egl == EGL14.EGL_NO_CONTEXT || !EGL14.eglMakeCurrent(dpy, off, off, egl)) { error = "no GLES 3 context"; return false; }
        return true;
    }

    private void takeSurface() {
        synchronized (lock) {
            if (!surfaceChanged) return;
            EGL14.eglMakeCurrent(dpy, off, off, egl);
            if (win != EGL14.EGL_NO_SURFACE) { EGL14.eglDestroySurface(dpy, win); win = EGL14.EGL_NO_SURFACE; }
            if (surface != null && surface.isValid()) {
                try { win = EGL14.eglCreateWindowSurface(dpy, config, surface, new int[] { EGL14.EGL_NONE }, 0); } catch (IllegalArgumentException e) { win = EGL14.EGL_NO_SURFACE; }
                if (win == null) win = EGL14.EGL_NO_SURFACE;
                screen();
            }
            if (video != null) EGL14.eglMakeCurrent(dpy, vwin, vwin, egl); // the screen came or went while a video is made
            shownVsync = -1;
            surfaceChanged = false; lock.notifyAll();
        }
    }

    private void loop() {
        try {
            if (!start()) return;
            while (!quit) {
                if (surfaceChanged) takeSurface();
                if (wantVideo != video && ready.isEmpty()) switchVideo();
                if (drop != null && video == null) dropNow();
                Batch b = ready.poll(wantVideo != video ? 1 : 50, TimeUnit.MILLISECONDS);
                if (b == null) continue;
                String s = b.s; int n = b.n; b.s = null;
                free.add(b); // the game may prepare the next frame while this one is drawn
                VideoOut made = video; long t0 = made == null ? 0 : System.nanoTime();
                execute(s, n);
                if (made != null) made.workNs += System.nanoTime() - t0;
                if (error != null) break;
            }
        } catch (InterruptedException e) { /* stop() */
        } catch (Throwable t) { error = String.valueOf(t);
        } finally {
            synchronized (lock) { surfaceChanged = false; lock.notifyAll(); }
            if (dpy != EGL14.EGL_NO_DISPLAY) {
                EGL14.eglMakeCurrent(dpy, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT);
                if (win != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(dpy, win);
                if (vwin != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(dpy, vwin);
                if (off != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(dpy, off);
                if (egl != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(dpy, egl);
                EGL14.eglReleaseThread();
            }
        }
    }

    // the picture is drawn at the game's own resolution; the display hardware scales it up for free
    @Override public void size(final int w, final int h) {
        if (w == wantW && h == wantH || video != null) return;
        wantW = w; wantH = h; wantSince = System.nanoTime();
        post(new Runnable() { @Override public void run() { getHolder().setFixedSize(w, h); } });
    }

    private static final int[] DEPTH = { GLES30.GL_DEPTH };

    @Override public void endFrame(boolean pace) {
        long v = vsync;
        // depth is not needed any more: saves writing it back to memory. Bindings stay untouched, three.js caches them
        if (engine.target == 0) GLES30.glInvalidateFramebuffer(GLES30.GL_DRAW_FRAMEBUFFER, 1, DEPTH, 0);
        // after a resolution change the last picture stays up until the window has the new size (a few ms)
        if (video != null) {
            EGLExt.eglPresentationTimeANDROID(dpy, vwin, video.nextTime());
            video.swapping(true);
            boolean ok = EGL14.eglSwapBuffers(dpy, vwin); // waits here while the encoder is busy
            video.swapping(false);
            if (!ok) video.lost(EGL14.eglGetError());
            fence(); return;
        }
        boolean fits = haveW == wantW && haveH == wantH || System.nanoTime() - wantSince > 500000000L;
        if (win != EGL14.EGL_NO_SURFACE && fits && !surfaceChanged && (pace || v != shownVsync)) {
            shownVsync = v; shown++;
            if (!EGL14.eglSwapBuffers(dpy, win)) {
                int e = EGL14.eglGetError();
                if (e == EGL14.EGL_CONTEXT_LOST) error = "GPU context lost";
                else synchronized (lock) { surfaceChanged = true; } // the window went away: make it again
            }
        }
        fence();
        if (engine.frames == 240) onHealthy.run();
    }

    // never more than two frames ahead of the GPU
    private void fence() {
        int i = fenceI; fenceI = 1 - fenceI;
        if (fences[i] != 0) { GLES30.glClientWaitSync(fences[i], GLES30.GL_SYNC_FLUSH_COMMANDS_BIT, 1000000000L); GLES30.glDeleteSync(fences[i]); }
        fences[i] = GLES30.glFenceSync(GLES30.GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
        GLES30.glFlush();
    }
}
