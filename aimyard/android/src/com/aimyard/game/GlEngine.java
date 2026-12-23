package com.aimyard.game;

import android.opengl.GLES30;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.IntBuffer;
import java.nio.charset.Charset;

/**
 * Native engine, GPU half: runs the command stream written by web/nativegl.js.
 * Opcodes and argument order must match that file. Only talks to GLES30, knows
 * nothing about windows or threads (see GlView), so it also runs in tools/enginetest.
 */
final class GlEngine {
    /** What the stream asks of the window. */
    interface Host {
        void size(int w, int h);
        void endFrame(boolean pace);
    }

    private final Host host;
    private String error = null;

    // three.js ids -> GL names. Ids are shared by all kinds of objects and only grow.
    private int[] names = new int[4096];
    private final int[] one = new int[1];
    private final float[] fv = new float[4096];
    private final int[] iv = new int[4096];
    private ByteBuffer bytes = ByteBuffer.allocateDirect(1 << 20).order(ByteOrder.nativeOrder());
    private IntBuffer words = bytes.asIntBuffer();
    private static final Charset UTF8 = Charset.forName("UTF-8");

    int draws, frames;
    /** GL name of the framebuffer being drawn to (0 = the screen). */
    int target;

    GlEngine(Host h) { host = h; }

    /** The first problem since start, or null. */
    String error() { return error; }

    private void fail(String s) { if (error == null) error = s; }

    // ------------------------------------------------------------------ stream decoding
    /** 4 characters ('0' + 6 bits) -> 3 bytes, little endian words. Returns the word count. */
    static int decode(byte[] s, int len, int[] out, int wordCount) {
        int acc = 0, sh = 0, w = 0;
        for (int i = 0; i + 3 < len && w < wordCount; i += 4) {
            int v = (s[i] - 48) << 18 | (s[i + 1] - 48) << 12 | (s[i + 2] - 48) << 6 | (s[i + 3] - 48);
            // v holds three bytes, first byte on top
            int b = v >>> 16;
            acc |= b << sh; sh += 8; if (sh == 32) { out[w++] = acc; acc = 0; sh = 0; if (w == wordCount) break; }
            b = v >>> 8 & 255;
            acc |= b << sh; sh += 8; if (sh == 32) { out[w++] = acc; acc = 0; sh = 0; if (w == wordCount) break; }
            b = v & 255;
            acc |= b << sh; sh += 8; if (sh == 32) { out[w++] = acc; acc = 0; sh = 0; }
        }
        return w;
    }

    private int name(int id) { return id < names.length ? names[id] : 0; }

    private void put(int id, int glName) {
        if (id >= names.length) names = java.util.Arrays.copyOf(names, Math.max(id + 1, names.length * 2));
        names[id] = glName;
    }

    private static float f(int bits) { return Float.intBitsToFloat(bits); }

    /** Copies byteLen bytes (packed in words) into a direct buffer. */
    private ByteBuffer raw(int[] a, int at, int byteLen) {
        int w = byteLen + 3 >> 2;
        if (words.capacity() < w) { bytes = ByteBuffer.allocateDirect(w * 8).order(ByteOrder.nativeOrder()); words = bytes.asIntBuffer(); }
        words.clear(); words.put(a, at, w);
        bytes.clear(); bytes.limit(byteLen);
        return bytes;
    }

    private static String text(int[] a, int at, int byteLen) {
        byte[] b = new byte[byteLen];
        for (int i = 0; i < byteLen; i++) b[i] = (byte) (a[at + (i >> 2)] >>> ((i & 3) << 3));
        return new String(b, UTF8);
    }

    private int texture(int id) {
        if (id == 0) return 0;
        int t = name(id); if (t == 0) { GLES30.glGenTextures(1, one, 0); put(id, t = one[0]); } return t;
    }
    private int buffer(int id) {
        if (id == 0) return 0;
        int t = name(id); if (t == 0) { GLES30.glGenBuffers(1, one, 0); put(id, t = one[0]); } return t;
    }
    private int vao(int id) {
        if (id == 0) return 0;
        int t = name(id); if (t == 0) { GLES30.glGenVertexArrays(1, one, 0); put(id, t = one[0]); } return t;
    }
    private int fbo(int id) {
        if (id == 0) return 0;
        int t = name(id); if (t == 0) { GLES30.glGenFramebuffers(1, one, 0); put(id, t = one[0]); } return t;
    }
    private int rbo(int id) {
        if (id == 0) return 0;
        int t = name(id); if (t == 0) { GLES30.glGenRenderbuffers(1, one, 0); put(id, t = one[0]); } return t;
    }

    private int shader(int type, String src) {
        int s = GLES30.glCreateShader(type);
        GLES30.glShaderSource(s, src);
        GLES30.glCompileShader(s);
        GLES30.glGetShaderiv(s, GLES30.GL_COMPILE_STATUS, one, 0);
        if (one[0] == 0) fail("shader: " + GLES30.glGetShaderInfoLog(s));
        return s;
    }

    private void program(int[] a, int p) {
        int id = a[p++];
        int n = a[p++]; String vs = text(a, p, n); p += n + 3 >> 2;
        n = a[p++]; String fs = text(a, p, n); p += n + 3 >> 2;
        int prog = GLES30.glCreateProgram(), v = shader(GLES30.GL_VERTEX_SHADER, vs), fr = shader(GLES30.GL_FRAGMENT_SHADER, fs);
        GLES30.glAttachShader(prog, v); GLES30.glAttachShader(prog, fr);
        int at = a[p++];
        for (int i = 0; i < at; i++) { int loc = a[p++]; n = a[p++]; GLES30.glBindAttribLocation(prog, loc, text(a, p, n)); p += n + 3 >> 2; }
        GLES30.glLinkProgram(prog);
        GLES30.glGetProgramiv(prog, GLES30.GL_LINK_STATUS, one, 0);
        if (one[0] == 0) fail("link: " + GLES30.glGetProgramInfoLog(prog));
        GLES30.glDeleteShader(v); GLES30.glDeleteShader(fr);
        put(id, prog);
    }

    // uniform locations: stored + 1 so that 0 means "not there"
    private int loc(int id) { return name(id) - 1; }

    // ------------------------------------------------------------------ execution
    void run(int[] a, int n) {
        int p = 0;
        while (p < n) {
            int head = a[p], len = head >>> 8, q = p + 1;
            if (len == 0) { fail("bad stream at " + p); return; }
            switch (head & 255) {
                case 1: frames++; host.endFrame(a[q] != 0); break;
                case 2: host.size(a[q], a[q + 1]); break;
                case 3: program(a, q); break;
                case 4: put(a[q], GLES30.glGetUniformLocation(name(a[q + 1]), text(a, q + 3, a[q + 2])) + 1); break;
                case 5: GLES30.glUseProgram(name(a[q])); break;
                case 6: GLES30.glDeleteProgram(name(a[q])); put(a[q], 0); break;

                case 10: GLES30.glBindBuffer(a[q], buffer(a[q + 1])); break;
                case 11: GLES30.glBufferData(a[q], a[q + 1], null, a[q + 2]); break;
                case 12: GLES30.glBufferSubData(a[q], a[q + 1], a[q + 2], raw(a, q + 3, a[q + 2])); break;
                case 13: one[0] = name(a[q]); if (one[0] != 0) GLES30.glDeleteBuffers(1, one, 0); put(a[q], 0); break;
                case 14: GLES30.glBindBufferBase(a[q], a[q + 1], buffer(a[q + 2])); break;
                case 15: GLES30.glUniformBlockBinding(name(a[q]), a[q + 1], a[q + 2]); break;
                case 16: GLES30.glBindVertexArray(vao(a[q])); break;
                case 17: one[0] = name(a[q]); if (one[0] != 0) GLES30.glDeleteVertexArrays(1, one, 0); put(a[q], 0); break;
                case 18: GLES30.glEnableVertexAttribArray(a[q]); break;
                case 19: GLES30.glDisableVertexAttribArray(a[q]); break;
                case 20: GLES30.glVertexAttribPointer(a[q], a[q + 1], a[q + 2], a[q + 3] != 0, a[q + 4], a[q + 5]); break;
                case 21: GLES30.glVertexAttribIPointer(a[q], a[q + 1], a[q + 2], a[q + 3], a[q + 4]); break;
                case 22: GLES30.glVertexAttribDivisor(a[q], a[q + 1]); break;
                case 23: GLES30.glVertexAttrib4f(a[q], f(a[q + 1]), f(a[q + 2]), f(a[q + 3]), f(a[q + 4])); break;

                case 30: GLES30.glActiveTexture(a[q]); break;
                case 31: GLES30.glBindTexture(a[q], texture(a[q + 1])); break;
                case 32: GLES30.glTexParameteri(a[q], a[q + 1], a[q + 2]); break;
                case 33: GLES30.glTexParameterf(a[q], a[q + 1], f(a[q + 2])); break;
                case 34: GLES30.glTexStorage2D(a[q], a[q + 1], a[q + 2], a[q + 3], a[q + 4]); break;
                case 35: GLES30.glTexStorage3D(a[q], a[q + 1], a[q + 2], a[q + 3], a[q + 4], a[q + 5]); break;
                case 36: GLES30.glTexImage2D(a[q], a[q + 1], a[q + 2], a[q + 3], a[q + 4], 0, a[q + 5], a[q + 6], null); break;
                case 37:
                    GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 1);
                    GLES30.glTexSubImage2D(a[q], a[q + 1], a[q + 2], a[q + 3], a[q + 4], a[q + 5], a[q + 6], a[q + 7], raw(a, q + 9, a[q + 8])); break;
                case 38: GLES30.glTexImage3D(a[q], a[q + 1], a[q + 2], a[q + 3], a[q + 4], a[q + 5], 0, a[q + 6], a[q + 7], null); break;
                case 39:
                    GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 1);
                    GLES30.glTexSubImage3D(a[q], a[q + 1], a[q + 2], a[q + 3], a[q + 4], a[q + 5], a[q + 6], a[q + 7], a[q + 8], a[q + 9], raw(a, q + 11, a[q + 10])); break;
                case 40: GLES30.glGenerateMipmap(a[q]); break;
                case 41: one[0] = name(a[q]); if (one[0] != 0) GLES30.glDeleteTextures(1, one, 0); put(a[q], 0); break;
                case 42: GLES30.glCopyTexSubImage2D(a[q], a[q + 1], a[q + 2], a[q + 3], a[q + 4], a[q + 5], a[q + 6], a[q + 7]); break;

                case 50: { int b = fbo(a[q + 1]); if (a[q] != GLES30.GL_READ_FRAMEBUFFER) target = b; GLES30.glBindFramebuffer(a[q], b); break; }
                case 51: GLES30.glFramebufferTexture2D(a[q], a[q + 1], a[q + 2], texture(a[q + 3]), a[q + 4]); break;
                case 52: GLES30.glFramebufferTextureLayer(a[q], a[q + 1], texture(a[q + 2]), a[q + 3], a[q + 4]); break;
                case 53: GLES30.glFramebufferRenderbuffer(a[q], a[q + 1], GLES30.GL_RENDERBUFFER, rbo(a[q + 2])); break;
                case 54: GLES30.glBindRenderbuffer(GLES30.GL_RENDERBUFFER, rbo(a[q])); break;
                case 55: GLES30.glRenderbufferStorage(GLES30.GL_RENDERBUFFER, a[q], a[q + 1], a[q + 2]); break;
                case 56: GLES30.glRenderbufferStorageMultisample(GLES30.GL_RENDERBUFFER, a[q], a[q + 1], a[q + 2], a[q + 3]); break;
                case 57: GLES30.glBlitFramebuffer(a[q], a[q + 1], a[q + 2], a[q + 3], a[q + 4], a[q + 5], a[q + 6], a[q + 7], a[q + 8], a[q + 9]); break;
                case 58: { int k = len - 2; System.arraycopy(a, q + 1, iv, 0, k); GLES30.glInvalidateFramebuffer(a[q], k, iv, 0); break; }
                case 59: { int k = len - 1; System.arraycopy(a, q, iv, 0, k); GLES30.glDrawBuffers(k, iv, 0); break; }
                case 60: GLES30.glReadBuffer(a[q]); break;
                case 61: one[0] = name(a[q]); if (one[0] != 0) GLES30.glDeleteFramebuffers(1, one, 0); put(a[q], 0); break;
                case 62: one[0] = name(a[q]); if (one[0] != 0) GLES30.glDeleteRenderbuffers(1, one, 0); put(a[q], 0); break;

                case 70: GLES30.glEnable(a[q]); break;
                case 71: GLES30.glDisable(a[q]); break;
                case 72: GLES30.glDepthFunc(a[q]); break;
                case 73: GLES30.glDepthMask(a[q] != 0); break;
                case 74: GLES30.glColorMask((a[q] & 1) != 0, (a[q] & 2) != 0, (a[q] & 4) != 0, (a[q] & 8) != 0); break;
                case 75: GLES30.glCullFace(a[q]); break;
                case 76: GLES30.glFrontFace(a[q]); break;
                case 77: GLES30.glBlendFuncSeparate(a[q], a[q + 1], a[q + 2], a[q + 3]); break;
                case 78: GLES30.glBlendEquationSeparate(a[q], a[q + 1]); break;
                case 79: GLES30.glBlendColor(f(a[q]), f(a[q + 1]), f(a[q + 2]), f(a[q + 3])); break;
                case 80: GLES30.glStencilFunc(a[q], a[q + 1], a[q + 2]); break;
                case 81: GLES30.glStencilOp(a[q], a[q + 1], a[q + 2]); break;
                case 82: GLES30.glStencilMask(a[q]); break;
                case 83: GLES30.glPolygonOffset(f(a[q]), f(a[q + 1])); break;
                case 84: GLES30.glLineWidth(f(a[q])); break;
                case 85: GLES30.glViewport(a[q], a[q + 1], a[q + 2], a[q + 3]); break;
                case 86: GLES30.glScissor(a[q], a[q + 1], a[q + 2], a[q + 3]); break;
                case 87: GLES30.glClearColor(f(a[q]), f(a[q + 1]), f(a[q + 2]), f(a[q + 3])); break;
                case 88: GLES30.glClearDepthf(f(a[q])); break;
                case 89: GLES30.glClearStencil(a[q]); break;
                case 90: GLES30.glClear(a[q]); break;
                case 91: for (int i = 0; i < 4; i++) fv[i] = f(a[q + 2 + i]); GLES30.glClearBufferfv(a[q], a[q + 1], fv, 0); break;

                case 100: GLES30.glUniform1f(loc(a[q]), f(a[q + 1])); break;
                case 101: GLES30.glUniform2f(loc(a[q]), f(a[q + 1]), f(a[q + 2])); break;
                case 102: GLES30.glUniform3f(loc(a[q]), f(a[q + 1]), f(a[q + 2]), f(a[q + 3])); break;
                case 103: GLES30.glUniform4f(loc(a[q]), f(a[q + 1]), f(a[q + 2]), f(a[q + 3]), f(a[q + 4])); break;
                case 104: GLES30.glUniform1i(loc(a[q]), a[q + 1]); break;
                case 105: GLES30.glUniform2i(loc(a[q]), a[q + 1], a[q + 2]); break;
                case 106: GLES30.glUniform3i(loc(a[q]), a[q + 1], a[q + 2], a[q + 3]); break;
                case 107: GLES30.glUniform4i(loc(a[q]), a[q + 1], a[q + 2], a[q + 3], a[q + 4]); break;
                case 108: { int k = Math.min(len - 3, fv.length), c = a[q + 1], l = loc(a[q]); for (int i = 0; i < k; i++) fv[i] = f(a[q + 2 + i]);
                    if (c == 1) GLES30.glUniform1fv(l, k, fv, 0); else if (c == 2) GLES30.glUniform2fv(l, k / 2, fv, 0); else if (c == 3) GLES30.glUniform3fv(l, k / 3, fv, 0); else GLES30.glUniform4fv(l, k / 4, fv, 0); break; }
                case 109: { int k = Math.min(len - 3, iv.length), c = a[q + 1], l = loc(a[q]); System.arraycopy(a, q + 2, iv, 0, k);
                    if (c == 1) GLES30.glUniform1iv(l, k, iv, 0); else if (c == 2) GLES30.glUniform2iv(l, k / 2, iv, 0); else if (c == 3) GLES30.glUniform3iv(l, k / 3, iv, 0); else GLES30.glUniform4iv(l, k / 4, iv, 0); break; }
                case 110: { int k = Math.min(len - 3, iv.length), c = a[q + 1], l = loc(a[q]); System.arraycopy(a, q + 2, iv, 0, k);
                    if (c == 1) GLES30.glUniform1uiv(l, k, iv, 0); else if (c == 2) GLES30.glUniform2uiv(l, k / 2, iv, 0); else if (c == 3) GLES30.glUniform3uiv(l, k / 3, iv, 0); else GLES30.glUniform4uiv(l, k / 4, iv, 0); break; }
                case 111: { int k = Math.min(len - 4, fv.length), c = a[q + 1], l = loc(a[q]); boolean t = a[q + 2] != 0; for (int i = 0; i < k; i++) fv[i] = f(a[q + 3 + i]);
                    if (c == 4) GLES30.glUniformMatrix4fv(l, k / 16, t, fv, 0); else if (c == 3) GLES30.glUniformMatrix3fv(l, k / 9, t, fv, 0); else GLES30.glUniformMatrix2fv(l, k / 4, t, fv, 0); break; }

                case 120: draws++; GLES30.glDrawArrays(a[q], a[q + 1], a[q + 2]); break;
                case 121: draws++; GLES30.glDrawElements(a[q], a[q + 1], a[q + 2], a[q + 3]); break;
                case 122: draws++; GLES30.glDrawArraysInstanced(a[q], a[q + 1], a[q + 2], a[q + 3]); break;
                case 123: draws++; GLES30.glDrawElementsInstanced(a[q], a[q + 1], a[q + 2], a[q + 3], a[q + 4]); break;
                default: fail("unknown op " + (head & 255)); return;
            }
            p += len;
        }
    }
}
