"""Writes android/opengl/GLES30.java: the methods GlEngine/GlView use, forwarded to LWJGL,
so the Android GL code can run on a PC driver (Mesa).  usage: genshim.py android.jar src... outdir"""
import re, subprocess, sys, os
jar, *srcs, out = sys.argv[1:]
used = set(re.findall(r'GLES30\.(\w+)', ''.join(open(s).read() for s in srcs)))
sig = {}
consts = {}
for c in ('android.opengl.GLES20', 'android.opengl.GLES30'):
    t = subprocess.run(['javap', '-constants', '-classpath', jar, c], capture_output=True, text=True).stdout
    for m in re.finditer(r'public static native (\S+) (\w+)\((.*?)\);', t): sig.setdefault(m[2], []).append((m[1], m[3].split(', ') if m[3] else []))
    for m in re.finditer(r'public static final int (\w+) = (-?\d+);', t): consts[m[1]] = m[2]
L = 'org.lwjgl.opengles.GLES30.'
special = {
 'glShaderSource': 'public static void glShaderSource(int s, String t) { %sglShaderSource(s, t); }',
 'glGetShaderInfoLog': 'public static String glGetShaderInfoLog(int s) { return %sglGetShaderInfoLog(s); }',
 'glGetProgramInfoLog': 'public static String glGetProgramInfoLog(int s) { return %sglGetProgramInfoLog(s); }',
 'glBindAttribLocation': 'public static void glBindAttribLocation(int p, int i, String n) { %sglBindAttribLocation(p, i, n); }',
 'glGetUniformLocation': 'public static int glGetUniformLocation(int p, String n) { return %sglGetUniformLocation(p, n); }',
 'glBufferData': 'public static void glBufferData(int t, int n, java.nio.Buffer b, int u) { if (b != null) throw new Error(); %sglBufferData(t, (long) n, u); }',
 'glBufferSubData': 'public static void glBufferSubData(int t, int o, int n, java.nio.Buffer b) { %sglBufferSubData(t, (long) o, (java.nio.ByteBuffer) b); }',
 'glTexImage2D': 'public static void glTexImage2D(int a, int b, int c, int d, int e, int f, int g, int h, java.nio.Buffer x) { %sglTexImage2D(a, b, c, d, e, f, g, h, (java.nio.ByteBuffer) x); }',
 'glTexImage3D': 'public static void glTexImage3D(int a, int b, int c, int d, int e, int i, int f, int g, int h, java.nio.Buffer x) { %sglTexImage3D(a, b, c, d, e, i, f, g, h, (java.nio.ByteBuffer) x); }',
 'glTexSubImage2D': 'public static void glTexSubImage2D(int a, int b, int c, int d, int e, int f, int g, int h, java.nio.Buffer x) { %sglTexSubImage2D(a, b, c, d, e, f, g, h, (java.nio.ByteBuffer) x); }',
 'glTexSubImage3D': 'public static void glTexSubImage3D(int a, int b, int c, int d, int e, int f, int i, int j, int g, int h, java.nio.Buffer x) { %sglTexSubImage3D(a, b, c, d, e, f, i, j, g, h, (java.nio.ByteBuffer) x); }',
 'glVertexAttribPointer': 'public static void glVertexAttribPointer(int i, int s, int t, boolean n, int st, int o) { %sglVertexAttribPointer(i, s, t, n, st, (long) o); }',
 'glVertexAttribIPointer': 'public static void glVertexAttribIPointer(int i, int s, int t, int st, int o) { %sglVertexAttribIPointer(i, s, t, st, (long) o); }',
 'glDrawElements': 'public static void glDrawElements(int m, int c, int t, int o) { %sglDrawElements(m, c, t, (long) o); }',
 'glDrawElementsInstanced': 'public static void glDrawElementsInstanced(int m, int c, int t, int o, int n) { %sglDrawElementsInstanced(m, c, t, (long) o, n); }',
 'glFenceSync': 'public static long glFenceSync(int a, int b) { return %sglFenceSync(a, b); }',
}
o = ['package android.opengl;', 'import java.util.Arrays;', 'public class GLES30 {']
o += [f'  public static final int {c} = {consts[c]};' for c in sorted(used) if c.startswith('GL_')]
for m in sorted(x for x in used if x.startswith('gl')):
    if m in special: o.append('  ' + special[m] % L); continue
    prim = [s for s in sig[m] if all(p in ('int', 'float', 'boolean', 'long') for p in s[1])]
    if prim:
        r, ps = prim[0]; o.append(f"  public static {r} {m}({', '.join(f'{p} a{i}' for i, p in enumerate(ps))}) {{ {'' if r == 'void' else 'return '}{L}{m}({', '.join(f'a{i}' for i in range(len(ps)))}); }}"); continue
    r, ps = next(s for s in sig[m] if any('[]' in p for p in s[1]))
    a = ', '.join(f'{p} a{i}' for i, p in enumerate(ps)); k = next(i for i, p in enumerate(ps) if '[]' in p)
    if m.startswith('glUniform'):
        comp = int(re.search(r'(\d)', m)[1]); comp = comp * comp if 'Matrix' in m else comp
        tr = 'a2, ' if 'Matrix' in m else ''
        o.append(f"  public static void {m}({a}) {{ {L}{m}(a0, {tr}Arrays.copyOfRange(a{k}, a{k+1}, a{k+1} + a1 * {comp})); }}")
    elif m.startswith(('glGen', 'glDelete')): o.append(f"  public static void {m}({a}) {{ if (a0 != 1) throw new Error(); {L}{m}(a1); }}")
    elif m == 'glInvalidateFramebuffer': o.append(f"  public static void {m}({a}) {{ {L}{m}(a0, Arrays.copyOfRange(a2, a3, a3 + a1)); }}")
    elif m == 'glDrawBuffers': o.append(f"  public static void {m}({a}) {{ {L}{m}(Arrays.copyOfRange(a1, a2, a2 + a0)); }}")
    else: o.append(f"  public static void {m}({a}) {{ {L}{m}({', '.join(f'a{i}' for i in range(k + 1))}); }}")
o.append('}')
d = os.path.join(out, 'android/opengl'); os.makedirs(d, exist_ok=True); open(d + '/GLES30.java', 'w').write('\n'.join(o))
