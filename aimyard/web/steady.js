// Steady aim: takes the shake out of gyro and thumb input without slowing real movement.
// No page, no three.js, so it can be tested in Node (tools/steadytest.mjs).
//
// It knows nothing about targets: this is not aim assist. All angles are degrees of view.
//
//   hold    near standstill the view is held like by friction: movement inside a small radius is
//           kept back, anything beyond it moves the view 1:1. The faster the hand really travels,
//           the smaller the radius, and what was kept back is given back. Nothing gets lost.
//   follow  while the beam fires the hold is half as strong, and travel in one direction frees it
//   brake   right after a fast flick the radius is larger for a moment: the rebound of the hands
//           and the "back and forth" stay inside it
//   tap     pressing a button knocks the phone: the same for a moment around the tap
//   swipe   while the thumb swipes fast, the gyro counts less, so that the push of the thumb on
//           the phone does not add to the flick
//   lift    a thumb that leaves the screen rolls off it: that last bit of movement is taken back
const step = (v, a, b) => { const x = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a); return x * x * (3 - 2 * x); };
const fade = (dt, tau) => 1 - Math.exp(-dt / tau);

// one input (gyro or thumb) with two axes
class Hold {
  constructor() { this.reset(); }
  reset() { this.ex = this.ey = 0; this.qx = this.qy = 0; this.sx = this.sy = 0; this.lx = this.ly = 0; this.follow = 0; this.fx = this.fy = 0; this.brake = 0; this.top = this.peak = 0; this.stopped = false; this.open = 0; this.x = this.y = 0; }
  // a flick has ended: forget the travel, so that the hold takes over now and not when the average has calmed down
  stop() { this.brake = 0.3; this.top = this.peak = 0; this.sx = this.fx; this.sy = this.fy; this.lx = this.ly = this.follow = 0; this.open = Math.min(this.open, 0.3); }
  // dx, dy: movement in this frame, r: radius, soft: smoothing at standstill (s), slow..fast: speeds (deg/s) between held and free
  run(dx, dy, dt, r, soft, slow, fast, beam) {
    const ks = fade(dt, 0.055), kf = fade(dt, 0.014);
    this.sx += (dx / dt - this.sx) * ks; this.sy += (dy / dt - this.sy) * ks; // travel: shaking cancels itself out here
    this.fx += (dx / dt - this.fx) * kf; this.fy += (dy / dt - this.fy) * kf; // the present
    const vs = Math.hypot(this.sx, this.sy), vf = Math.hypot(this.fx, this.fy);
    // following a target: the same direction for longer than any shake. Stays for a moment when the target turns around
    const kl = fade(dt, 0.12); this.lx += (dx / dt - this.lx) * kl; this.ly += (dy / dt - this.ly) * kl;
    const f = step(Math.hypot(this.lx, this.ly), slow * 0.5, slow * 1.15); this.follow = f > this.follow ? f : this.follow * Math.exp(-dt / 0.35);
    // a flick: free at once. Its end: brake
    if (vf > this.top) this.top = vf; else this.top *= Math.exp(-dt / 0.2);
    this.stopped = this.top > 60 && vf < Math.max(9, this.peak * 0.1); if (vf > this.peak || this.top < 20) this.peak = vf;
    if (this.stopped) this.stop();
    this.brake = Math.max(0, this.brake - dt);
    const want = Math.max(beam ? this.follow * 0.95 : 0, step(vs, slow, fast), step(vf, fast * 2.6, fast * 4.5)) * (this.brake > 0 && vf < 60 ? 0.3 : 1);
    this.open += (want - this.open) * (want > this.open ? fade(dt, 0.006) : fade(dt, 0.02));
    const g = this.open, R = r * (1 - g) * (this.brake > 0 ? 2.1 : 1);
    this.ex += dx; this.ey += dy;
    const e = Math.hypot(this.ex, this.ey); let ox = 0, oy = 0;
    if (e > R) { const k = (e - R) / e; ox = this.ex * k; oy = this.ey * k; }
    this.ex -= ox; this.ey -= oy;
    // soften what gets through at low speed
    this.qx += ox; this.qy += oy; const t = soft * (1 - g), k = t > 0.0005 ? fade(dt, t) : 1;
    this.x = this.qx * k; this.y = this.qy * k; this.qx -= this.x; this.qy -= this.y;
  }
}

export class Steady {
  constructor() { this.g = new Hold(); this.t = new Hold(); this.level = 0; this.swipe = this.tapOn = true; this.reset(); }
  reset() { this.g.reset(); this.t.reset(); this.tap = 0; this.thumb = 0; this.gain = 1; this.back = []; this.clock = 0; this.since = -9; this.x = this.y = 0; }
  set(level, swipe = true, tapOn = true) { this.level = level; this.swipe = swipe; this.tapOn = tapOn; }
  radius() { return this.level * 0.08; }
  touched() { this.since = this.clock; this.back.length = 0; } // a thumb starts to aim
  pressed() { if (this.tapOn && this.level > 0) this.tap = 0.11; }
  // gx, gy: gyro, tx, ty: thumb, movement of this frame. Result in x, y
  run(gx, gy, tx, ty, dt, beam = false) {
    if (!(this.level > 0) || !(dt > 0)) { this.x = gx + tx; this.y = gy + ty; return this; }
    dt = Math.min(dt, 0.1); this.clock += dt; this.tap = Math.max(0, this.tap - dt);
    const L = this.level / 10, r = this.radius() * (beam ? 0.5 : 1); // the beam has to follow, a shot has to stand
    this.t.run(tx, ty, dt, r * 0.45, 0.012 * L, 5, 16, beam);
    this.thumb += (Math.hypot(tx, ty) / dt - this.thumb) * fade(dt, Math.hypot(tx, ty) / dt > this.thumb ? 0.02 : 0.07);
    if (this.t.stopped) this.g.stop(); // the thumb stopped its flick: the phone still swings
    this.gain = this.swipe ? 1 - 0.7 * step(this.thumb, 25, 110) : 1;
    const calm = this.tap > 0 && this.g.open < 0.5;
    this.g.run(gx * this.gain, gy * this.gain, dt, r * (calm ? 2.2 : 1), (beam ? 0.02 : 0.05) * L, 4 + 14 * L, 14 + 30 * L, beam);
    this.x = this.g.x + this.t.x; this.y = this.g.y + this.t.y;
    const b = this.back; b.push(this.clock, this.t.x, this.t.y); while (b.length > 3 && b[0] < this.clock - 0.13) b.splice(0, 3);
    return this;
  }
  // the thumb left the screen: returns the roll-off to take back, or null
  lifted() {
    if (!(this.level > 0)) return null; let x = 0, y = 0, px = 0, py = 0; const b = this.back, held = this.clock - this.since;
    for (let i = 0; i < b.length; i += 3) if (b[i] > this.clock - 0.045) { x += b[i + 1]; y += b[i + 2]; } else { px += b[i + 1]; py += b[i + 2]; }
    const roll = Math.hypot(x, y), before = Math.hypot(px, py); this.back.length = 0;
    return this.tapOn && held > 0.14 && roll > 0.02 && roll < 0.9 && before < 0.35 ? [-x, -y] : null; // only after the thumb had come to rest: swipes and quick nudges keep everything
  }
}
