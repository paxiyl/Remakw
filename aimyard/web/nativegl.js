// Native engine, web half.
//
// Inside the Android app the 3D picture is not drawn by the WebView. This file gives
// three.js an object that looks like a WebGL2 context but only writes every call into a
// compact command stream. The stream goes to GlEngine.java, which runs it on its own GPU
// thread straight on the screen surface. The WebView's compositor (which ties drawing to
// the display refresh) is out of the picture; the shaders and every graphics setting stay
// exactly the same, because it is still the same scene and the same GLSL.
//
// A tiny real WebGL2 context (1x1) answers the questions that need an answer right away:
// limits, extensions, and the attributes / uniforms of a compiled shader.
//
// Stream: 32-bit words, [op | wordCount << 8, ...args]. Sent as text, 6 bits per character
// ('0' + value), because the WebView bridge only carries strings. OP must match GlEngine.java.

export const OP = {
  END: 1, SIZE: 2, PROGRAM: 3, UNILOC: 4, USE: 5, DELPROG: 6,
  BINDBUF: 10, BUFDATA: 11, BUFSUB: 12, DELBUF: 13, BUFBASE: 14, UBLOCK: 15,
  BINDVAO: 16, DELVAO: 17, ENATTR: 18, DISATTR: 19, ATTRPTR: 20, ATTRIPTR: 21, ATTRDIV: 22, ATTRF: 23,
  ACTIVETEX: 30, BINDTEX: 31, TEXPARI: 32, TEXPARF: 33, TEXSTORE2: 34, TEXSTORE3: 35, TEXIMG2: 36, TEXSUB2: 37, TEXIMG3: 38, TEXSUB3: 39, MIPMAP: 40, DELTEX: 41, COPYSUB2: 42,
  BINDFB: 50, FBTEX: 51, FBTEXLAYER: 52, FBRB: 53, BINDRB: 54, RBSTORE: 55, RBSTOREMS: 56, BLIT: 57, INVAL: 58, DRAWBUFS: 59, READBUF: 60, DELFB: 61, DELRB: 62,
  ENABLE: 70, DISABLE: 71, DEPTHFUNC: 72, DEPTHMASK: 73, COLORMASK: 74, CULLFACE: 75, FRONTFACE: 76, BLENDFUNC: 77, BLENDEQ: 78, BLENDCOLOR: 79, STFUNC: 80, STOP: 81, STMASK: 82, POLYOFF: 83, LINEW: 84,
  VIEWPORT: 85, SCISSOR: 86, CLEARCOLOR: 87, CLEARDEPTH: 88, CLEARST: 89, CLEAR: 90, CLEARBUFF: 91,
  U1F: 100, U2F: 101, U3F: 102, U4F: 103, U1I: 104, U2I: 105, U3I: 106, U4I: 107, UFV: 108, UIV: 109, UUV: 110, UMAT: 111,
  DRAWARR: 120, DRAWEL: 121, DRAWARRI: 122, DRAWELI: 123,
};
const MAX_CHUNK = 1 << 18;   // words per data piece (1 MB): big uploads are split
const FLUSH_AT = 1 << 19;    // send early when a frame carries this many words (map loading)

export function createNativeGL(bridge, canvas) {
  const shadow = document.createElement('canvas'); shadow.width = shadow.height = 1;
  const R = shadow.getContext('webgl2', { antialias: false, depth: false, alpha: false, powerPreference: 'low-power' });
  if (!R) return null;

  let W = new ArrayBuffer(1 << 20), i32 = new Int32Array(W), f32 = new Float32Array(W), u8 = new Uint8Array(W), n = 0;
  function need(k) {
    if (n + k <= i32.length) return;
    let len = i32.length; while (len < n + k) len *= 2;
    const b = new ArrayBuffer(len * 4), x = new Int32Array(b); x.set(i32.subarray(0, n)); W = b; i32 = x; f32 = new Float32Array(b); u8 = new Uint8Array(b);
  }
  const op = (o, k) => { if (n + k + 1 > i32.length) need(k + 1); i32[n++] = o | (k + 1) << 8; };
  const p0 = (o) => { op(o, 0); };
  const p1 = (o, a) => { op(o, 1); i32[n++] = a; };
  const p2 = (o, a, b) => { op(o, 2); i32[n++] = a; i32[n++] = b; };
  const p3 = (o, a, b, c) => { op(o, 3); i32[n++] = a; i32[n++] = b; i32[n++] = c; };
  const p4 = (o, a, b, c, d) => { op(o, 4); i32[n++] = a; i32[n++] = b; i32[n++] = c; i32[n++] = d; };
  const pn = (o, ...a) => { op(o, a.length); for (let i = 0; i < a.length; i++) i32[n++] = a[i]; };
  // byte payload: [args..., byteLength, bytes padded to words]
  function data(o, args, bytes) {
    const w = (bytes.length + 3) >> 2;
    op(o, args.length + 1 + w);
    for (let i = 0; i < args.length; i++) i32[n++] = args[i];
    i32[n++] = bytes.length;
    if (w) i32[n + w - 1] = 0;
    u8.set(bytes, n * 4); n += w;
    if (n > FLUSH_AT) flush();
  }
  const enc = new TextEncoder();
  const text = (s) => { const b = enc.encode(s), w = (b.length + 3) >> 2; need(w + 1); i32[n++] = b.length; if (w) i32[n + w - 1] = 0; u8.set(b, n * 4); n += w; };

  // ---- sending
  let chars = new Uint8Array(1 << 20); const dec = new TextDecoder('latin1');
  let sent = 0, sentWords = 0, failed = null;
  const gyro = [0, 0]; // radians turned, collected from the replies
  function flush() {
    if (!n) return;
    const nb = n * 4, m = Math.ceil(nb / 3) * 4; // 3 bytes -> 4 characters
    if (chars.length < m) chars = new Uint8Array(m * 2);
    if (nb + 3 > u8.length) need(1);
    u8[nb] = u8[nb + 1] = u8[nb + 2] = 0;
    let c = 0;
    for (let i = 0; i < nb; i += 3) {
      const a = u8[i], b = u8[i + 1], d = u8[i + 2];
      chars[c++] = 48 + (a >> 2); chars[c++] = 48 + ((a & 3) << 4 | b >> 4); chars[c++] = 48 + ((b & 15) << 2 | d >> 6); chars[c++] = 48 + (d & 63);
    }
    sent++; sentWords += n;
    const words = n; n = 0;
    const r = bridge.glSubmit(dec.decode(chars.subarray(0, c)), words);
    if (r) { if (r[0] === '!') failed = r.slice(1); else { const k = r.indexOf(','); gyro[0] += +r.slice(0, k) || 0; gyro[1] += +r.slice(k + 1) || 0; } }
  }

  // ---- pixel sources -> bytes, with WebGL's flip / premultiply rules applied here
  const ps = { flip: false, premul: false, align: 4, rowLen: 0, skipPx: 0, skipRows: 0 };
  const FMT_N = { [R.RGBA]: 4, [R.RGBA_INTEGER]: 4, [R.RGB]: 3, [R.RGB_INTEGER]: 3, [R.RG]: 2, [R.RG_INTEGER]: 2, [R.RED]: 1, [R.RED_INTEGER]: 1, [R.DEPTH_COMPONENT]: 1, [R.ALPHA]: 1, [R.LUMINANCE]: 1, [R.LUMINANCE_ALPHA]: 2 };
  const TYPE_B = { [R.UNSIGNED_BYTE]: 1, [R.BYTE]: 1, [R.UNSIGNED_SHORT]: 2, [R.SHORT]: 2, [R.HALF_FLOAT]: 2, [R.UNSIGNED_INT]: 4, [R.INT]: 4, [R.FLOAT]: 4 };
  const px = (fmt, type) => (TYPE_B[type] && FMT_N[fmt] ? TYPE_B[type] * FMT_N[fmt] : 4); // the packed types used here are 4 bytes
  let c2 = null;
  function fromDom(src, fmt) {
    const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
    let img;
    if (typeof ImageData !== 'undefined' && src instanceof ImageData) img = src;
    else if (src.inMemory) img = src.getContext('2d').getImageData(0, 0, w, h); // a 2D canvas that is not on the graphics chip
    else {
      c2 = c2 || document.createElement('canvas'); c2.width = w; c2.height = h;
      const g = c2.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, w, h); g.drawImage(src, 0, 0); img = g.getImageData(0, 0, w, h);
    }
    let b = new Uint8Array(img.data.buffer, img.data.byteOffset, w * h * 4);
    const k = FMT_N[fmt] || 4;
    if (k !== 4) { const o = new Uint8Array(w * h * k); for (let i = 0, j = 0; i < b.length; i += 4) for (let q = 0; q < k; q++) o[j++] = b[i + q]; b = o; }
    return { w, h, b, k };
  }
  function tidy(b, w, h, bpp, stride, premul) { // tight rows, flipped / premultiplied when asked
    const row = w * bpp;
    if (!ps.flip && !premul && stride === row) return b;
    const o = new Uint8Array(row * h);
    for (let y = 0; y < h; y++) { const s = (ps.flip ? h - 1 - y : y) * stride; o.set(b.subarray(s, s + row), y * row); }
    if (premul) for (let i = 0; i < o.length; i += 4) { const a = o[i + 3]; if (a < 255) { o[i] = Math.round(o[i] * a / 255); o[i + 1] = Math.round(o[i + 1] * a / 255); o[i + 2] = Math.round(o[i + 2] * a / 255); } }
    return o;
  }
  const bytesOf = (v, off = 0, len) => { const e = v.BYTES_PER_ELEMENT || 1; return v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset + off * e, len ? len * e : v.byteLength - off * e); };
  function arrayPixels(v, w, h, d, fmt, type, off) {
    const bpp = px(fmt, type), rl = ps.rowLen || w, stride = Math.ceil(rl * bpp / ps.align) * ps.align;
    let b = bytesOf(v, off || 0); const start = ps.skipRows * stride + ps.skipPx * bpp; if (start) b = b.subarray(start);
    if (d > 1 || h === 1 && stride !== w * bpp) return b.subarray(0, w * h * d * bpp); // 3D data here is always tight
    return tidy(b, w, h, bpp, stride, ps.premul && fmt === R.RGBA && type === R.UNSIGNED_BYTE);
  }
  function sub2(t, lv, x, y, w, h, fmt, type, b) { // rows in pieces of at most MAX_CHUNK
    const row = w * px(fmt, type), rows = Math.max(1, Math.floor(MAX_CHUNK * 4 / row));
    for (let r = 0; r < h; r += rows) { const k = Math.min(rows, h - r); data(OP.TEXSUB2, [t, lv, x, y + r, w, k, fmt, type], b.subarray(r * row, (r + k) * row)); }
  }

  // ---- objects
  let nid = 1; const mk = () => ({ id: nid++ }), idOf = (o) => (o ? o.id : 0);
  let curProg = null, fbDraw = null;
  const gl = { canvas, isNative: true };
  for (let P = WebGL2RenderingContext.prototype; P && P !== Object.prototype; P = Object.getPrototypeOf(P)) for (const k of Object.getOwnPropertyNames(P)) if (/^[A-Z][A-Z0-9_]*$/.test(k)) gl[k] = R[k];
  Object.defineProperty(gl, 'drawingBufferWidth', { get: () => canvas.width }); Object.defineProperty(gl, 'drawingBufferHeight', { get: () => canvas.height });
  const params = new Map();
  Object.assign(gl, {
    getContextAttributes: () => ({ alpha: false, antialias: false, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false }),
    isContextLost: () => false, getError: () => 0,
    getSupportedExtensions: () => ['EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear', 'EXT_texture_filter_anisotropic'].filter((e) => R.getExtension(e)),
    getExtension: (e) => (/^(EXT_color_buffer_(half_)?float|OES_texture_float_linear|EXT_texture_filter_anisotropic)$/.test(e) ? R.getExtension(e) : null),
    getParameter(p) {
      if (p === 0x8B4D) return Math.min(32, R.getParameter(p)); // combined texture units: the page's driver may offer more than the native one, 32 is guaranteed
      if (p === R.VIEWPORT || p === R.SCISSOR_BOX) return new Int32Array([0, 0, canvas.width, canvas.height]);
      if (p === R.FRAMEBUFFER_BINDING) return fbDraw;
      if (!params.has(p)) params.set(p, R.getParameter(p)); return params.get(p);
    },
    getShaderPrecisionFormat: (a, b) => R.getShaderPrecisionFormat(a, b),
    getInternalformatParameter: (a, b, c) => R.getInternalformatParameter(a, b, c),
    checkFramebufferStatus: () => R.FRAMEBUFFER_COMPLETE,
    flush() {}, finish() {}, readPixels(x, y, w, h, f, t, out) { if (out && out.fill) out.fill(0); },
    fenceSync: () => ({}), deleteSync() {}, getSyncParameter: () => R.SIGNALED, clientWaitSync: () => R.ALREADY_SIGNALED,

    // ---- shaders: compiled twice, here for the answers and in the engine for real
    createShader: (t) => ({ t, s: '', r: R.createShader(t) }),
    shaderSource(s, src) { s.s = src; R.shaderSource(s.r, src); }, compileShader(s) { R.compileShader(s.r); },
    getShaderParameter: (s, p) => R.getShaderParameter(s.r, p), getShaderInfoLog: (s) => R.getShaderInfoLog(s.r), getShaderSource: (s) => s.s,
    deleteShader(s) { if (s) R.deleteShader(s.r); },
    createProgram: () => ({ id: nid++, r: R.createProgram(), sh: [], u: new Map() }),
    attachShader(p, s) { p.sh.push(s); R.attachShader(p.r, s.r); }, detachShader(p, s) { R.detachShader(p.r, s.r); },
    bindAttribLocation(p, i, name) { R.bindAttribLocation(p.r, i, name); },
    linkProgram(p) {
      R.linkProgram(p.r);
      if (!R.getProgramParameter(p.r, R.LINK_STATUS)) return; // three.js reports it from the real log
      const at = []; const na = R.getProgramParameter(p.r, R.ACTIVE_ATTRIBUTES);
      for (let i = 0; i < na; i++) { const a = R.getActiveAttrib(p.r, i), l = R.getAttribLocation(p.r, a.name); if (l >= 0) at.push([l, a.name]); }
      const st = n; op(OP.PROGRAM, 0); need(1); i32[n++] = p.id;
      text(p.sh.find((s) => s.t === R.VERTEX_SHADER).s); text(p.sh.find((s) => s.t === R.FRAGMENT_SHADER).s);
      need(1); i32[n++] = at.length; for (const [l, name] of at) { need(1); i32[n++] = l; text(name); }
      i32[st] = OP.PROGRAM | (n - st) << 8;
    },
    getProgramParameter: (p, x) => R.getProgramParameter(p.r, x), getProgramInfoLog: (p) => R.getProgramInfoLog(p.r),
    getActiveUniform: (p, i) => R.getActiveUniform(p.r, i), getActiveAttrib: (p, i) => R.getActiveAttrib(p.r, i), getAttribLocation: (p, s) => R.getAttribLocation(p.r, s),
    getUniformLocation(p, name) {
      let l = p.u.get(name); if (l !== undefined) return l;
      l = R.getUniformLocation(p.r, name) ? mk() : null; p.u.set(name, l);
      if (l) { const st = n; op(OP.UNILOC, 0); need(2); i32[n++] = l.id; i32[n++] = p.id; text(name); i32[st] = OP.UNILOC | (n - st) << 8; }
      return l;
    },
    getUniformBlockIndex: (p, s) => R.getUniformBlockIndex(p.r, s), uniformBlockBinding(p, a, b) { p3(OP.UBLOCK, p.id, a, b); },
    useProgram(p) { curProg = p; p1(OP.USE, idOf(p)); }, deleteProgram(p) { if (p) { R.deleteProgram(p.r); p1(OP.DELPROG, p.id); } },

    // ---- buffers and vertex layouts
    createBuffer: mk, bindBuffer(t, b) { p2(OP.BINDBUF, t, idOf(b)); }, deleteBuffer(b) { if (b) p1(OP.DELBUF, b.id); }, bindBufferBase(t, i, b) { p3(OP.BUFBASE, t, i, idOf(b)); },
    bufferData(t, v, use, off, len) {
      if (typeof v === 'number') { p3(OP.BUFDATA, t, v, use); return; }
      const b = bytesOf(v, off || 0, len); p3(OP.BUFDATA, t, b.length, use); subBuf(t, 0, b);
    },
    bufferSubData(t, at, v, off, len) { subBuf(t, at, bytesOf(v, off || 0, len)); },
    createVertexArray: mk, bindVertexArray(v) { p1(OP.BINDVAO, idOf(v)); }, deleteVertexArray(v) { if (v) p1(OP.DELVAO, v.id); },
    enableVertexAttribArray(i) { p1(OP.ENATTR, i); }, disableVertexAttribArray(i) { p1(OP.DISATTR, i); }, vertexAttribDivisor(i, d) { p2(OP.ATTRDIV, i, d); },
    vertexAttribPointer(i, s, t, nm, st, off) { pn(OP.ATTRPTR, i, s, t, nm ? 1 : 0, st, off); }, vertexAttribIPointer(i, s, t, st, off) { pn(OP.ATTRIPTR, i, s, t, st, off); },
    vertexAttrib1fv(i, v) { attrF(i, v[0], 0, 0, 1); }, vertexAttrib2fv(i, v) { attrF(i, v[0], v[1], 0, 1); }, vertexAttrib3fv(i, v) { attrF(i, v[0], v[1], v[2], 1); }, vertexAttrib4fv(i, v) { attrF(i, v[0], v[1], v[2], v[3]); },

    // ---- textures
    createTexture: mk, activeTexture(u) { p1(OP.ACTIVETEX, u); }, bindTexture(t, x) { p2(OP.BINDTEX, t, idOf(x)); }, deleteTexture(x) { if (x) p1(OP.DELTEX, x.id); },
    texParameteri(t, k, v) { p3(OP.TEXPARI, t, k, v); }, texParameterf(t, k, v) { op(OP.TEXPARF, 3); i32[n++] = t; i32[n++] = k; f32[n++] = v; },
    pixelStorei(k, v) {
      if (k === R.UNPACK_FLIP_Y_WEBGL) ps.flip = !!v; else if (k === R.UNPACK_PREMULTIPLY_ALPHA_WEBGL) ps.premul = !!v; else if (k === R.UNPACK_ALIGNMENT) ps.align = v;
      else if (k === R.UNPACK_ROW_LENGTH) ps.rowLen = v; else if (k === R.UNPACK_SKIP_PIXELS) ps.skipPx = v; else if (k === R.UNPACK_SKIP_ROWS) ps.skipRows = v;
    },
    texStorage2D(t, l, f, w, h) { pn(OP.TEXSTORE2, t, l, f, w, h); }, texStorage3D(t, l, f, w, h, d) { pn(OP.TEXSTORE3, t, l, f, w, h, d); },
    texImage2D(t, lv, inf, ...a) {
      if (a.length <= 3) { const [fmt, type, src] = a, s = fromDom(src, fmt); pn(OP.TEXIMG2, t, lv, inf, s.w, s.h, fmt, type); sub2(t, lv, 0, 0, s.w, s.h, fmt, type, tidy(s.b, s.w, s.h, s.k, s.w * s.k, ps.premul && s.k === 4)); return; }
      const [w, h, , fmt, type, src, off] = a; pn(OP.TEXIMG2, t, lv, inf, w, h, fmt, type);
      if (src) sub2(t, lv, 0, 0, w, h, fmt, type, src.BYTES_PER_ELEMENT ? arrayPixels(src, w, h, 1, fmt, type, off) : fromDom(src, fmt).b);
    },
    texSubImage2D(t, lv, x, y, ...a) {
      if (a.length <= 3) { const [fmt, type, src] = a, s = fromDom(src, fmt); sub2(t, lv, x, y, s.w, s.h, fmt, type, tidy(s.b, s.w, s.h, s.k, s.w * s.k, ps.premul && s.k === 4)); return; }
      const [w, h, fmt, type, src, off] = a; if (!src) return;
      if (src.BYTES_PER_ELEMENT) sub2(t, lv, x, y, w, h, fmt, type, arrayPixels(src, w, h, 1, fmt, type, off)); else { const s = fromDom(src, fmt); sub2(t, lv, x, y, s.w, s.h, fmt, type, tidy(s.b, s.w, s.h, s.k, s.w * s.k, ps.premul && s.k === 4)); }
    },
    texImage3D(t, lv, inf, w, h, d, bd, fmt, type, src) { pn(OP.TEXIMG3, t, lv, inf, w, h, d, fmt, type); if (src) data(OP.TEXSUB3, [t, lv, 0, 0, 0, w, h, d, fmt, type], arrayPixels(src, w, h, d, fmt, type, 0)); },
    texSubImage3D(t, lv, x, y, z, w, h, d, fmt, type, src, off) { if (src) data(OP.TEXSUB3, [t, lv, x, y, z, w, h, d, fmt, type], arrayPixels(src, w, h, d, fmt, type, off)); },
    generateMipmap(t) { p1(OP.MIPMAP, t); }, copyTexSubImage2D(...a) { pn(OP.COPYSUB2, ...a); },

    // ---- render targets
    createFramebuffer: mk, bindFramebuffer(t, f) { if (t !== R.READ_FRAMEBUFFER) fbDraw = f; p2(OP.BINDFB, t, idOf(f)); }, deleteFramebuffer(f) { if (f) p1(OP.DELFB, f.id); },
    framebufferTexture2D(t, a, tt, x, l) { pn(OP.FBTEX, t, a, tt, idOf(x), l); }, framebufferTextureLayer(t, a, x, l, z) { pn(OP.FBTEXLAYER, t, a, idOf(x), l, z); },
    createRenderbuffer: mk, bindRenderbuffer(t, r) { p1(OP.BINDRB, idOf(r)); }, deleteRenderbuffer(r) { if (r) p1(OP.DELRB, r.id); }, framebufferRenderbuffer(t, a, rt, r) { p3(OP.FBRB, t, a, idOf(r)); },
    renderbufferStorage(t, f, w, h) { p3(OP.RBSTORE, f, w, h); }, renderbufferStorageMultisample(t, s, f, w, h) { p4(OP.RBSTOREMS, s, f, w, h); },
    blitFramebuffer(...a) { pn(OP.BLIT, ...a); }, invalidateFramebuffer(t, a) { pn(OP.INVAL, t, ...a); }, drawBuffers(a) { pn(OP.DRAWBUFS, ...a); }, readBuffer(b) { p1(OP.READBUF, b); },

    // ---- fixed state
    enable(c) { p1(OP.ENABLE, c); }, disable(c) { p1(OP.DISABLE, c); }, depthFunc(f) { p1(OP.DEPTHFUNC, f); }, depthMask(b) { p1(OP.DEPTHMASK, b ? 1 : 0); }, colorMask(a, b, c, d) { p1(OP.COLORMASK, (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0)); },
    cullFace(f) { p1(OP.CULLFACE, f); }, frontFace(f) { p1(OP.FRONTFACE, f); },
    blendFunc(a, b) { p4(OP.BLENDFUNC, a, b, a, b); }, blendFuncSeparate(a, b, c, d) { p4(OP.BLENDFUNC, a, b, c, d); }, blendEquation(e) { p2(OP.BLENDEQ, e, e); }, blendEquationSeparate(a, b) { p2(OP.BLENDEQ, a, b); }, blendColor(a, b, c, d) { f4(OP.BLENDCOLOR, a, b, c, d); },
    stencilFunc(f, r, m) { p3(OP.STFUNC, f, r, m); }, stencilOp(a, b, c) { p3(OP.STOP, a, b, c); }, stencilMask(m) { p1(OP.STMASK, m); },
    polygonOffset(a, b) { op(OP.POLYOFF, 2); f32[n++] = a; f32[n++] = b; }, lineWidth(w) { op(OP.LINEW, 1); f32[n++] = w; },
    viewport(x, y, w, h) { p4(OP.VIEWPORT, x, y, w, h); }, scissor(x, y, w, h) { p4(OP.SCISSOR, x, y, w, h); },
    clearColor(r, g, b, a) { f4(OP.CLEARCOLOR, r, g, b, a); }, clearDepth(d) { op(OP.CLEARDEPTH, 1); f32[n++] = d; }, clearStencil(s) { p1(OP.CLEARST, s); }, clear(m) { p1(OP.CLEAR, m); },
    clearBufferfv(b, i, v) { op(OP.CLEARBUFF, 6); i32[n++] = b; i32[n++] = i; for (let k = 0; k < 4; k++) f32[n++] = v[k] || 0; },

    // ---- uniforms
    uniform1f(l, a) { if (l) { op(OP.U1F, 2); i32[n++] = l.id; f32[n++] = a; } },
    uniform2f(l, a, b) { if (l) { op(OP.U2F, 3); i32[n++] = l.id; f32[n++] = a; f32[n++] = b; } },
    uniform3f(l, a, b, c) { if (l) { op(OP.U3F, 4); i32[n++] = l.id; f32[n++] = a; f32[n++] = b; f32[n++] = c; } },
    uniform4f(l, a, b, c, d) { if (l) { op(OP.U4F, 5); i32[n++] = l.id; f32[n++] = a; f32[n++] = b; f32[n++] = c; f32[n++] = d; } },
    uniform1i(l, a) { if (l) p2(OP.U1I, l.id, a); }, uniform2i(l, a, b) { if (l) p3(OP.U2I, l.id, a, b); }, uniform3i(l, a, b, c) { if (l) p4(OP.U3I, l.id, a, b, c); }, uniform4i(l, a, b, c, d) { if (l) pn(OP.U4I, l.id, a, b, c, d); },
    drawArrays(m, f, c) { p3(OP.DRAWARR, m, f, c); }, drawElements(m, c, t, o) { p4(OP.DRAWEL, m, c, t, o); },
    drawArraysInstanced(m, f, c, k) { p4(OP.DRAWARRI, m, f, c, k); }, drawElementsInstanced(m, c, t, o, k) { pn(OP.DRAWELI, m, c, t, o, k); },
  });
  const f4 = (o, a, b, c, d) => { op(o, 4); f32[n++] = a; f32[n++] = b; f32[n++] = c; f32[n++] = d; };
  const attrF = (i, a, b, c, d) => { op(OP.ATTRF, 5); i32[n++] = i; f32[n++] = a; f32[n++] = b; f32[n++] = c; f32[n++] = d; };
  function subBuf(t, at, b) { const st = MAX_CHUNK * 4; for (let k = 0; k < b.length; k += st) data(OP.BUFSUB, [t, at + k], b.subarray(k, Math.min(b.length, k + st))); }
  // [location, components, values...]
  for (let k = 1; k <= 4; k++) {
    gl[`uniform${k}fv`] = (l, v) => { if (!l) return; const m = v.length; op(OP.UFV, m + 2); i32[n++] = l.id; i32[n++] = k; for (let i = 0; i < m; i++) f32[n++] = v[i]; };
    gl[`uniform${k}iv`] = (l, v) => { if (!l) return; const m = v.length; op(OP.UIV, m + 2); i32[n++] = l.id; i32[n++] = k; for (let i = 0; i < m; i++) i32[n++] = v[i]; };
    gl[`uniform${k}uiv`] = (l, v) => { if (!l) return; const m = v.length; op(OP.UUV, m + 2); i32[n++] = l.id; i32[n++] = k; for (let i = 0; i < m; i++) i32[n++] = v[i]; };
    gl[`uniform${k}ui`] = (l, ...v) => { if (!l) return; op(OP.UUV, k + 2); i32[n++] = l.id; i32[n++] = k; for (let i = 0; i < k; i++) i32[n++] = v[i]; };
    if (k > 1) gl[`uniformMatrix${k}fv`] = (l, tr, v) => { if (!l) return; const m = v.length; op(OP.UMAT, m + 3); i32[n++] = l.id; i32[n++] = k; i32[n++] = tr ? 1 : 0; for (let i = 0; i < m; i++) f32[n++] = v[i]; };
  }

  let sw = 0, sh = 0;
  return {
    gl,
    // call once per frame, after everything is drawn. pace = true: show every frame (a frame
    // limit or VSync sets the rhythm); false: draw freely, the engine shows the newest one.
    endFrame(pace) {
      if (canvas.width !== sw || canvas.height !== sh) { sw = canvas.width; sh = canvas.height; p2(OP.SIZE, sw, sh); }
      p1(OP.END, pace ? 1 : 0); flush();
    },
    error: () => failed,
    // every reply carries the gyro motion, so aiming needs no extra trip over the bridge
    takeGyro() { const g = [gyro[0], gyro[1]]; gyro[0] = gyro[1] = 0; return g; },
    stats: () => ({ sent, sentWords }),
  };
}
