// Building blocks of the procedural sound set (Web Audio only, no assets).
// Ported 1:1 from the approved sound lab (docs/sound-lab/index.html): keep the
// numbers in step with it — the lab is where the sounds are auditioned.
//
// A Synth wraps one AudioContext and the shared buses the engine owns:
//   bus  — dry sum (→ compressor → master → limiter)
//   rev  — send into the hall reverb
//   dly  — send into the ping-pong delay (radar / sonar echoes)

export type Rig = {
  ctx: AudioContext;
  bus: AudioNode;
  rev: AudioNode;
  dly: AudioNode;
};

type ToneOpts = {
  type?: OscillatorType;
  a?: number;
  r?: number;
  peak?: number;
  pan?: number;
  send?: number;
  ds?: number;
  to?: number;
  glide?: number;
  lp?: number;
  hold?: number;
};

type BurstOpts = {
  type?: BiquadFilterType;
  f?: number;
  q?: number;
  d?: number;
  peak?: number;
  pan?: number;
  send?: number;
  to?: number;
};

type ShapeKind = "rise" | "fall" | "bell";

type Out = GainNode & { panParam?: AudioParam };

const MIN = 0.0001;

export class Synth {
  readonly c: AudioContext;
  private rig: Rig;
  private noiseBuf: AudioBuffer | null = null;

  constructor(rig: Rig) {
    this.rig = rig;
    this.c = rig.ctx;
  }

  get now() {
    return this.c.currentTime;
  }

  // ---- graph helpers -------------------------------------------------------
  osc(type: OscillatorType, f: number) {
    const o = this.c.createOscillator();
    o.type = type;
    o.frequency.value = f;
    return o;
  }
  filter(type: BiquadFilterType, f: number, q = 1) {
    const b = this.c.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }
  gain(v = 0) {
    const g = this.c.createGain();
    g.gain.value = v;
    return g;
  }
  noise() {
    if (!this.noiseBuf) {
      const n = this.c.sampleRate * 2;
      const buf = this.c.createBuffer(1, n, this.c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    const s = this.c.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    s.loopStart = Math.random();
    return s;
  }
  /** A voice's output: panned, into the dry bus, with reverb / delay sends. */
  out(pan = 0, send = 0.25, ds = 0): Out {
    const g: Out = this.gain(1);
    if (typeof this.c.createStereoPanner === "function") {
      const p = this.c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      p.connect(this.rig.bus);
      g.panParam = p.pan;
      if (send) p.connect(this.gain(send)).connect(this.rig.rev);
      if (ds) p.connect(this.gain(ds)).connect(this.rig.dly);
    } else {
      g.connect(this.rig.bus);
      if (send) g.connect(this.gain(send)).connect(this.rig.rev);
      if (ds) g.connect(this.gain(ds)).connect(this.rig.dly);
    }
    return g;
  }
  env(p: AudioParam, t: number, a: number, peak: number, r: number, hold = 0) {
    const pk = Math.max(0.0002, peak);
    p.cancelScheduledValues(t);
    p.setValueAtTime(MIN, t);
    p.exponentialRampToValueAtTime(pk, t + a);
    if (hold) p.setValueAtTime(pk, t + a + hold);
    p.exponentialRampToValueAtTime(MIN, t + a + hold + r);
  }
  shape(p: AudioParam, t: number, d: number, peak: number, kind: ShapeKind) {
    p.setValueAtTime(MIN, t);
    if (kind === "rise") {
      p.exponentialRampToValueAtTime(peak, t + d);
      p.linearRampToValueAtTime(0, t + d + 0.03);
    } else if (kind === "fall") {
      p.exponentialRampToValueAtTime(peak, t + 0.04);
      p.exponentialRampToValueAtTime(MIN, t + d);
    } else {
      p.exponentialRampToValueAtTime(peak, t + d * 0.6);
      p.exponentialRampToValueAtTime(MIN, t + d);
    }
  }
  run(src: AudioScheduledSourceNode, t: number, d: number) {
    src.start(t);
    src.stop(t + d);
  }
  private shaper(k: number) {
    const n = 1024;
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(k * x) / Math.tanh(k);
    }
    return c;
  }

  // ---- voices -----------------------------------------------------------------
  tone(t: number, f: number, o: ToneOpts = {}) {
    const { type = "sine", a = 0.005, r = 0.3, peak = 0.15, pan = 0, send = 0.25, ds = 0 } = o;
    const { to = 0, glide = 0.06, lp = 0, hold = 0 } = o;
    const out = this.out(pan, send, ds);
    const s = this.osc(type, f);
    const g = this.gain();
    let n: AudioNode = s;
    if (to) {
      s.frequency.setValueAtTime(f, t);
      s.frequency.exponentialRampToValueAtTime(to, t + glide);
    }
    if (lp) n = s.connect(this.filter("lowpass", lp, 0.8));
    n.connect(g).connect(out);
    this.env(g.gain, t, a, peak, r, hold);
    this.run(s, t, a + hold + r + 0.05);
  }
  /** Three inharmonic sine partials: the glassy click. */
  glass(t: number, f: number, peak = 0.12, r = 0.5, pan = 0, send = 0.35) {
    const out = this.out(pan, send);
    for (const [m, a, rr] of [
      [1, 1, 1],
      [2.76, 0.38, 0.6],
      [5.4, 0.14, 0.35],
    ]) {
      const s = this.osc("sine", f * m);
      const g = this.gain();
      s.connect(g).connect(out);
      this.env(g.gain, t, 0.003, peak * a, r * rr);
      this.run(s, t, r * rr + 0.05);
    }
  }
  burst(t: number, o: BurstOpts = {}) {
    const { type = "bandpass", f = 3000, q = 2, d = 0.03, peak = 0.15, pan = 0, send = 0.2 } = o;
    const out = this.out(pan, send);
    const n = this.noise();
    const b = this.filter(type, f, q);
    const g = this.gain();
    n.connect(b).connect(g).connect(out);
    if (o.to) {
      b.frequency.setValueAtTime(f, t);
      b.frequency.exponentialRampToValueAtTime(o.to, t + d);
    }
    this.env(g.gain, t, 0.002, peak, d);
    this.run(n, t, d + 0.05);
  }
  sub(t: number, from = 110, to = 40, peak = 0.8, r = 1.6) {
    const s = this.osc("sine", from);
    const g = this.gain();
    s.frequency.setValueAtTime(from, t);
    s.frequency.exponentialRampToValueAtTime(to, t + r * 0.7);
    s.connect(g).connect(this.out(0, 0));
    this.env(g.gain, t, 0.006, peak, r);
    this.run(s, t, r + 0.05);
  }
  /** The cinematic hit: detuned saw stack through drive, sub drop and a crack. */
  impact(t: number, root = 55, size = 1) {
    const out = this.out(0, 0.5);
    const lp = this.filter("lowpass", 150, 1.1);
    const sh = this.c.createWaveShaper();
    sh.curve = this.shaper(3);
    const g = this.gain();
    lp.connect(sh).connect(g).connect(out);
    [1, 1.006, 0.994, 1.5, 2, 2.004].forEach((m, i) => {
      const s = this.osc("sawtooth", root * m);
      s.connect(this.gain(i < 3 ? 0.3 : 0.16)).connect(lp);
      this.run(s, t, 4.3);
    });
    lp.frequency.setValueAtTime(140, t);
    lp.frequency.exponentialRampToValueAtTime(2000 * size, t + 0.07);
    lp.frequency.exponentialRampToValueAtTime(180, t + 3.2);
    this.env(g.gain, t, 0.015, 0.5 * size, 3.8, 0.2);
    this.sub(t, root * 2.4, root * 0.7, 0.9 * size, 2.2);
    this.burst(t, {
      type: "lowpass",
      f: 7000,
      q: 0.7,
      d: 0.9,
      peak: 0.45 * size,
      send: 0.7,
      to: 250,
    });
  }
  inhale(t: number, d = 0.4, peak = 0.3) {
    const n = this.noise();
    const hp = this.filter("highpass", 3000);
    const g = this.gain();
    n.connect(hp).connect(g).connect(this.out(0, 0.15));
    hp.frequency.setValueAtTime(3500, t);
    hp.frequency.exponentialRampToValueAtTime(250, t + d);
    g.gain.setValueAtTime(MIN, t);
    g.gain.exponentialRampToValueAtTime(peak, t + d);
    g.gain.linearRampToValueAtTime(0, t + d + 0.01);
    this.run(n, t, d + 0.03);
  }
  whoosh(
    t: number,
    d: number,
    o: { from?: number; mid?: number; to?: number; peak?: number; p0?: number; p1?: number } = {},
  ) {
    const { from = 400, mid = 2600, to = 500, peak = 0.3, p0 = -0.7, p1 = 0.7 } = o;
    const out = this.out(p0, 0.3);
    const n = this.noise();
    const bp = this.filter("bandpass", from, 1.4);
    const g = this.gain();
    n.connect(bp).connect(g).connect(out);
    bp.frequency.setValueAtTime(from, t);
    bp.frequency.exponentialRampToValueAtTime(mid, t + d * 0.6);
    bp.frequency.exponentialRampToValueAtTime(to, t + d);
    g.gain.setValueAtTime(MIN, t);
    g.gain.exponentialRampToValueAtTime(peak, t + d * 0.6);
    g.gain.exponentialRampToValueAtTime(MIN, t + d);
    if (out.panParam) {
      out.panParam.setValueAtTime(p0, t);
      out.panParam.linearRampToValueAtTime(p1, t + d);
    }
    this.run(n, t, d + 0.05);
  }
  /** Noise through a swept comb filter: the warp / jet-flange rush. */
  comb(
    t: number,
    d: number,
    o: {
      from?: number;
      to?: number;
      fb?: number;
      peak?: number;
      shape?: ShapeKind;
      bp?: number;
      p0?: number;
      p1?: number;
    } = {},
  ) {
    const { from = 0.012, to = 0.0015, fb = 0.86, peak = 0.06, shape = "bell", bp = 0 } = o;
    const out = this.out(o.p0 ?? 0, 0.3);
    const n = this.noise();
    const sum = this.gain(1);
    const dl = this.c.createDelay(0.05);
    const g = this.gain();
    let s: AudioNode = n;
    if (bp) s = n.connect(this.filter("bandpass", bp, 0.6));
    s.connect(sum);
    sum.connect(dl).connect(this.gain(fb)).connect(sum);
    sum.connect(g).connect(out);
    dl.delayTime.setValueAtTime(from, t);
    dl.delayTime.exponentialRampToValueAtTime(to, t + d);
    this.shape(g.gain, t, d, peak, shape);
    if (out.panParam && o.p1 !== undefined) {
      out.panParam.setValueAtTime(o.p0 ?? 0, t);
      out.panParam.linearRampToValueAtTime(o.p1, t + d);
    }
    this.run(n, t, d + 0.08);
  }
  /** Ring modulation: carrier × modulator, the metallic / robotic colour. */
  ring(
    t: number,
    f: number,
    mf: number,
    o: { r?: number; peak?: number; pan?: number; send?: number; type?: OscillatorType } = {},
  ) {
    const { r = 0.4, peak = 0.15, pan = 0, send = 0.3, type = "sine" } = o;
    const c = this.osc(type, f);
    const m = this.osc("sine", mf);
    const rm = this.gain(0);
    const g = this.gain();
    c.connect(rm);
    m.connect(rm.gain);
    rm.connect(g).connect(this.out(pan, send));
    this.env(g.gain, t, 0.003, peak, r);
    this.run(c, t, r + 0.05);
    this.run(m, t, r + 0.05);
  }
  /** Pitch + resonant-filter sweep: zaps, blips, sirens. */
  zap(
    t: number,
    f0: number,
    f1: number,
    d: number,
    o: {
      type?: OscillatorType;
      q?: number;
      c0?: number;
      c1?: number;
      peak?: number;
      pan?: number;
      send?: number;
      rise?: boolean;
    } = {},
  ) {
    const { type = "sawtooth", q = 10, peak = 0.15, pan = 0, send = 0.3, rise = false } = o;
    const c0 = Math.min(o.c0 ?? f0 * 4, 18000);
    const c1 = Math.min(o.c1 ?? f1 * 4, 18000);
    const s = this.osc(type, f0);
    const l = this.filter("lowpass", c0, q);
    const g = this.gain();
    s.connect(l).connect(g).connect(this.out(pan, send));
    s.frequency.setValueAtTime(f0, t);
    s.frequency.exponentialRampToValueAtTime(f1, t + d);
    l.frequency.setValueAtTime(c0, t);
    l.frequency.exponentialRampToValueAtTime(c1, t + d);
    if (rise) this.shape(g.gain, t, d, peak, "rise");
    else this.env(g.gain, t, 0.004, peak, d * 0.5, Math.max(0, d * 0.5 - 0.004));
    this.run(s, t, d + 0.08);
  }
  /** Sonar / radar ping: a sine that sinks a little, echoed by the delay. */
  ping(
    t: number,
    f: number,
    o: { peak?: number; r?: number; pan?: number; send?: number; ds?: number; drop?: number } = {},
  ) {
    const { peak = 0.12, r = 0.6, pan = 0, send = 0.5, ds = 0.5, drop = 0.92 } = o;
    this.tone(t, f, { to: f * drop, glide: r, peak, r, pan, send, ds });
  }
  /** Computer beep: a square through a band-pass. */
  beep(
    t: number,
    f: number,
    d = 0.06,
    o: { peak?: number; pan?: number; send?: number; ds?: number } = {},
  ) {
    const { peak = 0.08, pan = 0, send = 0.15, ds = 0 } = o;
    const s = this.osc("square", f);
    const g = this.gain();
    s.connect(this.filter("bandpass", f * 1.5, 1.2))
      .connect(g)
      .connect(this.out(pan, send, ds));
    this.env(g.gain, t, 0.002, peak, d * 0.5, d * 0.5);
    this.run(s, t, d + 0.05);
  }
  /** A stream of computer beeps: random, or stepping up / down. */
  data(
    t: number,
    d: number,
    o: {
      lo?: number;
      hi?: number;
      step?: number;
      peak?: number;
      dir?: number;
      spread?: number;
      ds?: number;
    } = {},
  ) {
    const { lo = 900, hi = 3200, step = 0.035, peak = 0.05, dir = 0, spread = 0.6, ds = 0 } = o;
    const n = Math.max(1, Math.floor(d / step));
    for (let i = 0; i < n; i++) {
      const x = i / n;
      let f =
        dir > 0
          ? lo * (hi / lo) ** x
          : dir < 0
            ? hi * (lo / hi) ** x
            : lo * (hi / lo) ** Math.random();
      f = Math.round(f / 50) * 50;
      this.beep(t + i * step, f, step * 0.7, {
        peak,
        pan: (Math.random() * 2 - 1) * spread,
        send: 0.1,
        ds,
      });
    }
  }
  /** Clicks that speed up from r0 to r1 per second: "charging". */
  pulses(t: number, d: number, r0: number, r1: number, o: { f?: number; peak?: number } = {}) {
    const { f = 1500, peak = 0.06 } = o;
    let x = 0;
    while (x < d) {
      const k = x / d;
      this.burst(t + x, {
        f: f * (1 + k),
        q: 8,
        d: 0.012,
        peak: peak * (0.4 + k * 0.6),
        send: 0.1,
      });
      x += 1 / (r0 * (r1 / r0) ** k);
    }
  }
  /** Octave stack sliding one octave: a rise (or fall) that feels endless. */
  shepard(t: number, d: number, dir: 1 | -1, o: { base?: number; peak?: number } = {}) {
    const { base = 55, peak = 0.1 } = o;
    const out = this.out(0, 0.35, 0.1);
    [0.25, 0.7, 1, 0.7, 0.25].forEach((w, i) => {
      const f0 = base * 2 ** i;
      const s = this.osc(i < 2 ? "triangle" : "sine", f0);
      const g = this.gain();
      s.frequency.setValueAtTime(f0, t);
      s.frequency.exponentialRampToValueAtTime(dir > 0 ? f0 * 2 : f0 / 2, t + d);
      s.connect(g).connect(out);
      this.shape(g.gain, t, d, peak * w, dir > 0 ? "rise" : "bell");
      this.run(s, t, d + 0.08);
    });
  }
  /** Detuned saws through a breathing resonant low-pass: the ship's drone. */
  drone(
    t: number,
    freqs: number[],
    d: number,
    o: { peak?: number; c0?: number; c1?: number; q?: number; a?: number; lfo?: number } = {},
  ) {
    const { peak = 0.07, c0 = 200, c1 = 1400, q = 6, a = 0.8, lfo = 0.3 } = o;
    const l = this.filter("lowpass", c0, q);
    const g = this.gain();
    const lf = this.osc("sine", lfo);
    lf.connect(this.gain(c1 * 0.12)).connect(l.frequency);
    l.connect(g).connect(this.out(0, 0.5, 0.15));
    for (const f of freqs)
      for (const dt of [0.995, 1.005]) {
        const s = this.osc("sawtooth", f * dt);
        s.connect(l);
        this.run(s, t, d + 0.1);
      }
    l.frequency.setValueAtTime(c0, t);
    l.frequency.exponentialRampToValueAtTime(c1, t + d * 0.5);
    l.frequency.exponentialRampToValueAtTime(c0, t + d);
    g.gain.setValueAtTime(MIN, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + d * 0.5);
    g.gain.exponentialRampToValueAtTime(MIN, t + d);
    this.run(lf, t, d + 0.1);
  }
  /** One sine gliding through notes with vibrato: the theremin line. */
  glideLine(
    t: number,
    notes: readonly number[],
    step: number,
    o: {
      peak?: number;
      vib?: number;
      depth?: number;
      send?: number;
      ds?: number;
      tail?: number;
    } = {},
  ) {
    const { peak = 0.1, vib = 5, depth = 0.008, send = 0.4, ds = 0.25, tail = 0.3 } = o;
    const s = this.osc("sine", notes[0]);
    const g = this.gain();
    const lf = this.osc("sine", vib);
    lf.connect(this.gain(notes[0] * depth)).connect(s.frequency);
    s.connect(g).connect(this.out(0, send, ds));
    notes.forEach((f, i) => {
      if (!i) return;
      const at = t + i * step;
      s.frequency.setValueAtTime(notes[i - 1], at - 0.04);
      s.frequency.exponentialRampToValueAtTime(f, at);
    });
    const D = notes.length * step;
    this.env(g.gain, t, 0.02, peak, tail, D - 0.02);
    this.run(s, t, D + tail + 0.1);
    this.run(lf, t, D + tail + 0.1);
  }
  crackle(t: number, d: number, n = 7, peak = 0.08) {
    for (let i = 0; i < n; i++)
      this.burst(t + Math.random() * d, {
        type: "highpass",
        f: 2500,
        q: 0.7,
        d: 0.01 + Math.random() * 0.03,
        peak: peak * (0.5 + Math.random() * 0.5),
        pan: Math.random() * 1.6 - 0.8,
        send: 0.3,
      });
  }
}
