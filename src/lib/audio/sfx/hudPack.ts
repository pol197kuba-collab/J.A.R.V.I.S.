// The HUD sound set (theme "jarvis"): synths, radar / sonar, comms and data
// streams. Ported from the approved sound lab (docs/sound-lab/index.html, v2;
// shutdown, denied, click, deny and warning are the v1 ones that were kept).
// Each sound schedules itself at `t` and returns its length in seconds.

import type { Synth } from "./synth";
import type { SfxName, SfxOpts } from "./sfxMap";

type Play = (s: Synth, t: number, o: SfxOpts) => number;

// ---- agent signatures ------------------------------------------------------------

type Voice = (s: Synth, t: number, n: readonly number[], k: number) => void;

const NOTES: Record<string, readonly number[]> = {
  jarvis: [587.33, 880, 1479.98],
  shield: [146.83, 110, 146.83],
  herald: [880, 1108.73, 1318.51],
  insight: [659.25, 987.77, 830.61],
  metric: [739.99, 739.99, 1108.73],
  forge: [196, 293.66],
};

const VOICE: Record<string, Voice> = {
  // a theremin-like line gliding through its notes
  jarvis: (s, t, n, k) =>
    s.glideLine(t, n, 0.13, { peak: 0.11 * k, vib: 5.5, depth: 0.01, send: 0.45, ds: 0.3 }),
  // resonant scanner pulses
  shield: (s, t, n, k) =>
    n.forEach((f, i) =>
      s.zap(t + i * 0.12, f, f, 0.12, {
        type: "square",
        q: 12,
        c0: f * 8,
        c1: f * 2,
        peak: 0.12 * k,
        pan: (i - 1) * 0.3,
        send: 0.25,
      }),
    ),
  // chirping transmissions
  herald: (s, t, n, k) =>
    n.forEach((f, i) =>
      s.tone(t + i * 0.09, f * 0.7, {
        to: f * 1.3,
        glide: 0.07,
        peak: 0.13 * k,
        r: 0.05,
        hold: 0.03,
        pan: (i - 1) * 0.4,
        send: 0.3,
        ds: 0.25,
      }),
    ),
  // sonar in the deep
  insight: (s, t, n, k) =>
    n.forEach((f, i) =>
      s.ping(t + i * 0.18, f * 0.5, {
        peak: 0.1 * k,
        r: 0.5,
        pan: (i - 1) * 0.5,
        ds: 0.5,
        drop: 0.9,
      }),
    ),
  // a data counter
  metric: (s, t, n, k) => {
    s.data(t, 0.3, { lo: n[0], hi: n[2] * 1.5, step: 0.03, peak: 0.08 * k, dir: 1, spread: 0.3 });
    s.beep(t + 0.32, n[2] * 1.5, 0.1, { peak: 0.11 * k });
  },
  // metallic forge hits
  forge: (s, t, n, k) =>
    n.forEach((f, i) => {
      s.ring(t + i * 0.16, f, f * 1.37, {
        r: 0.5,
        peak: 0.13 * k,
        pan: (i - 0.5) * 0.4,
        send: 0.45,
      });
      s.burst(t + i * 0.16, { type: "lowpass", f: 4000, q: 1, d: 0.03, peak: 0.12 * k });
    }),
};

const LEN: Record<string, number> = { forge: 0.35, insight: 0.55 };

function motif(
  s: Synth,
  t: number,
  agent: string | null | undefined,
  kind: "start" | "done" | "error",
) {
  // agents without a signature of their own (e.g. a newly added one) use the core's
  const id = agent && VOICE[agent] ? agent : "jarvis";
  const v = VOICE[id];
  const n = NOTES[id];
  const L = LEN[id] ?? 0.4;
  if (kind === "start") {
    v(s, t, n, 1);
    return 1.4;
  }
  if (kind === "done") {
    v(s, t, n, 0.85);
    s.zap(t + L, 220, 880, 0.3, { q: 12, c0: 400, c1: 6000, peak: 0.06, rise: true });
    s.ping(t + L + 0.3, n[0] * 2, { peak: 0.07, r: 0.7, ds: 0.5 });
    return 2;
  }
  v(
    s,
    t,
    n.map((f) => f * 0.94),
    0.9,
  );
  s.ring(t + L, 58, 31, { type: "sawtooth", r: 0.6, peak: 0.2, send: 0.2 });
  return 1.6;
}

// ---- the set ----------------------------------------------------------------------

function ignition(s: Synth, t: number, impactAt: number) {
  const R = Math.max(0.3, impactAt);
  const up = R - 0.08;
  s.shepard(t, up, 1, { base: 55, peak: 0.12 });
  s.comb(t, up, { from: 0.014, to: 0.0012, fb: 0.88, peak: 0.05, shape: "rise", bp: 1500 });
  s.pulses(t + Math.min(0.2, up * 0.1), up * 0.9, 3, 34, { f: 1400, peak: 0.08 });
  s.zap(t, 55, 220, up, { q: 14, c0: 150, c1: 4000, peak: 0.09, rise: true });
  const inh = Math.min(0.42, R - 0.1);
  s.inhale(t + R - 0.06 - inh, inh, 0.22);
  const T = t + R;
  s.impact(T, 49, 1);
  s.ring(T, 180, 233, { r: 2.2, peak: 0.15, send: 0.7 });
  s.zap(T, 900, 40, 1.6, { q: 14, c0: 7000, c1: 90, peak: 0.2, send: 0.6 });
  s.ping(T + 0.35, 1318.5, { peak: 0.09, r: 0.9, ds: 0.6 });
  s.drone(T + 0.3, [55, 82.4, 110, 164.8], 3.6, { peak: 0.06, c0: 180, c1: 1600, q: 7, a: 1 });
  s.data(T + 1.2, 1.1, { lo: 1200, hi: 3600, step: 0.045, peak: 0.025, spread: 0.8, ds: 0.2 });
  return R + 4;
}

function tunnel(s: Synth, t: number, d: number, v: number) {
  s.comb(t, d, {
    from: 0.01,
    to: 0.0016,
    fb: 0.85,
    peak: 0.06 * v,
    shape: "bell",
    p0: -0.7,
    p1: 0.7,
  });
  s.whoosh(t, d, { peak: 0.12 * v, from: 300, mid: 1800, to: 400 });
  s.sub(t, 70, 40, 0.25 * v, d);
  [0.12, 0.36, 0.55, 0.7, 0.82].forEach((x, i) => {
    const at = t + x * d;
    const p = i % 2 ? 0.75 : -0.75;
    s.zap(at, 1600 - i * 120, 300, 0.09, {
      type: "square",
      q: 9,
      c0: 5000,
      c1: 600,
      peak: 0.07 * v,
      pan: p,
      send: 0.25,
    });
    s.ring(at, 600 + i * 90, 410, { r: 0.12, peak: 0.05 * v, pan: p, send: 0.2 });
  });
  s.ping(t + d, 880, { peak: 0.07 * v, r: 0.6, ds: 0.5 });
  return d + 0.8;
}

const ORBIT = [880, 987.77, 1108.73, 1174.66, 1318.51, 1479.98, 1661.22, 1760];
const orbitPing = (s: Synth, t: number, i: number, of = 8) => {
  const f = ORBIT[((i % ORBIT.length) + ORBIT.length) % ORBIT.length];
  const p = Math.sin((i / Math.max(1, of)) * Math.PI * 2) * 0.8;
  s.ping(t, f, { peak: 0.07, r: 0.14, pan: p, send: 0.2, ds: 0.15, drop: 0.85 });
  s.burst(t, { type: "highpass", f: 7000, q: 0.7, d: 0.005, peak: 0.04, pan: p, send: 0 });
};

export const HUD_PACK: Record<SfxName, Play> = {
  ignition: (s, t, o) => ignition(s, t, o.impactAt ?? 2.18),
  ignitionMin: (s, t) => {
    s.drone(t, [110, 164.8, 220], 2.6, { peak: 0.06, c0: 250, c1: 1400, q: 4, a: 0.7 });
    s.ping(t + 0.5, 1318.5, { peak: 0.08, r: 0.9, ds: 0.5 });
    return 3;
  },
  engage: (s, t) => {
    s.zap(t, 110, 440, 0.6, { q: 13, c0: 200, c1: 6000, peak: 0.12, rise: true });
    s.pulses(t, 0.6, 6, 40, { f: 1800, peak: 0.06 });
    const T = t + 0.62;
    s.burst(T, { type: "lowpass", f: 3000, q: 1, d: 0.12, peak: 0.3 });
    s.sub(T, 140, 50, 0.55, 0.6);
    s.ring(T, 440, 570, { r: 0.6, peak: 0.1, send: 0.5 });
    s.ping(T + 0.05, 1760, { peak: 0.07, r: 0.6, ds: 0.5 });
    return 1.9;
  },
  access: (s, t) => {
    s.data(t, 0.28, { lo: 1000, hi: 3000, step: 0.028, peak: 0.045, dir: 1 });
    const T = t + 0.3;
    s.beep(T, 1046.5, 0.09, { peak: 0.1 });
    s.beep(T + 0.1, 1568, 0.22, { peak: 0.1, ds: 0.4 });
    s.ring(T + 0.1, 1568, 90, { r: 0.5, peak: 0.04, send: 0.4 });
    s.sub(T, 90, 55, 0.3, 0.7);
    return 1.6;
  },
  denied: (s, t) => {
    [0, 0.16].forEach((d, i) => {
      const f = i ? 293.66 : 349.23;
      s.tone(t + d, f, { type: "triangle", lp: 1100, peak: 0.2, r: 0.16, hold: 0.04, send: 0.15 });
      s.tone(t + d, f * 1.012, {
        type: "sawtooth",
        lp: 700,
        peak: 0.06,
        r: 0.16,
        hold: 0.04,
        send: 0.1,
      });
    });
    s.sub(t + 0.16, 80, 50, 0.4, 0.4);
    return 0.8;
  },
  shutdown: (s, t) => {
    const l = s.filter("lowpass", 3000, 1);
    const g = s.gain();
    l.connect(g).connect(s.out(0, 0.4));
    for (const f of [73.42, 110, 146.83]) {
      const o = s.osc("sawtooth", f);
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f / 4, t + 2.2);
      o.connect(l);
      s.run(o, t, 2.5);
    }
    l.frequency.setValueAtTime(3000, t);
    l.frequency.exponentialRampToValueAtTime(110, t + 2.2);
    s.env(g.gain, t, 0.03, 0.3, 2.3, 0.2);
    s.tone(t, 1400, { to: 70, glide: 2, peak: 0.08, r: 2.2, a: 0.02, send: 0.4 });
    s.burst(t + 2.3, { f: 2500, q: 4, d: 0.02, peak: 0.15 });
    s.sub(t + 2.3, 70, 35, 0.4, 0.6);
    return 3.2;
  },
  tunnel: (s, t, o) => tunnel(s, t, (o.durationMs ?? 950) / 1000, 1),
  fast: (s, t, o) => tunnel(s, t, (o.durationMs ?? 950 * 0.55) / 1000, 0.6),
  coreEnter: (s, t, o) => {
    const d = (o.durationMs ?? 1500) / 1000;
    s.shepard(t, d, -1, { base: 55, peak: 0.12 });
    s.comb(t, d, { from: 0.0015, to: 0.012, fb: 0.88, peak: 0.05, shape: "rise", bp: 1200 });
    s.pulses(t, d, 4, 30, { f: 900, peak: 0.06 });
    const T = t + d;
    s.sub(T, 62, 30, 0.95, 2);
    s.zap(T, 600, 35, 1.6, { q: 16, c0: 5000, c1: 60, peak: 0.2, send: 0.6 });
    s.ring(T, 110, 147, { r: 2, peak: 0.12, send: 0.7 });
    s.drone(T + 0.1, [55, 82.4, 110], 2.4, { peak: 0.05, c0: 150, c1: 900, q: 8, a: 0.5 });
    s.ping(T + 0.4, 659.25, { peak: 0.07, r: 1, ds: 0.6 });
    return d + 2.6;
  },
  coreLeave: (s, t, o) => {
    const d = (o.durationMs ?? 1350) / 1000;
    s.sub(t, 50, 38, 0.4, 0.5);
    s.comb(t, d, {
      from: 0.012,
      to: 0.0012,
      fb: 0.86,
      peak: 0.06,
      shape: "rise",
      p0: -0.3,
      p1: 0.5,
    });
    s.shepard(t, d, 1, { base: 110, peak: 0.09 });
    s.zap(t, 110, 880, d, { q: 12, c0: 300, c1: 7000, peak: 0.08, rise: true });
    // dives into the agent that owns the target module (if any)
    if (o.agent) motif(s, t + d, o.agent, "start");
    return d + 1.5;
  },
  menuOpen: (s, t) => {
    s.data(t, 0.26, { lo: 700, hi: 3200, step: 0.02, peak: 0.045, dir: 1, spread: 0.7 });
    s.zap(t, 220, 440, 0.35, { q: 12, c0: 300, c1: 5000, peak: 0.08, rise: true });
    s.burst(t, { type: "highpass", f: 3000, q: 0.7, d: 0.25, peak: 0.06, send: 0.5 });
    s.sub(t, 85, 60, 0.2, 0.4);
    s.ping(t + 0.3, 1760, { peak: 0.06, r: 0.5, ds: 0.5 });
    return 1.4;
  },
  menuClose: (s, t) => {
    s.data(t, 0.22, { lo: 700, hi: 3000, step: 0.02, peak: 0.04, dir: -1 });
    s.zap(t, 440, 110, 0.3, { q: 12, c0: 5000, c1: 200, peak: 0.07 });
    return 0.8;
  },
  orbitStep: (s, t, o) => {
    orbitPing(s, t, o.index ?? 0);
    return 0.4;
  },
  orbitSweep: (s, t, o) => {
    const n = Math.max(1, Math.min(8, o.count ?? 8));
    for (let i = 0; i < n; i++) orbitPing(s, t + i * 0.055, i, n);
    return 0.4 + n * 0.055;
  },
  lockOn: (s, t) => {
    for (const x of [0, 0.09, 0.16, 0.21]) s.beep(t + x, 1500, 0.035, { peak: 0.07 });
    s.beep(t + 0.25, 2000, 0.18, { peak: 0.09, ds: 0.3 });
    s.zap(t + 0.25, 1200, 60, 0.3, { type: "square", q: 8, c0: 4000, c1: 200, peak: 0.1 });
    s.sub(t + 0.25, 110, 55, 0.4, 0.4);
    return 1;
  },
  tick: (s, t) => {
    s.tone(t, 5200, { peak: 0.06, r: 0.012, send: 0 });
    s.burst(t, { type: "highpass", f: 7000, q: 0.7, d: 0.006, peak: 0.06, send: 0 });
    return 0.15;
  },
  click: (s, t) => {
    s.glass(t, 2093, 0.11, 0.16, 0, 0.15);
    s.burst(t, { f: 3500, q: 3, d: 0.006, peak: 0.12, send: 0.05 });
    return 0.4;
  },
  confirm: (s, t) => {
    s.beep(t, 1318.5, 0.06, { peak: 0.09 });
    s.beep(t + 0.07, 1975.5, 0.14, { peak: 0.1, ds: 0.35 });
    return 0.9;
  },
  deny: (s, t) => {
    [0, 0.12].forEach((d, i) => {
      const f = i ? 329.63 : 392;
      s.tone(t + d, f, { type: "triangle", lp: 1200, peak: 0.15, r: 0.12, send: 0.15 });
      s.tone(t + d, f * 1.01, { type: "sawtooth", lp: 800, peak: 0.04, r: 0.12, send: 0.05 });
    });
    return 0.5;
  },
  toggleOn: (s, t) => {
    s.zap(t, 220, 330, 0.09, { q: 14, c0: 400, c1: 4000, peak: 0.12, send: 0.1 });
    s.burst(t + 0.08, { f: 4500, q: 4, d: 0.005, peak: 0.06, send: 0 });
    return 0.3;
  },
  toggleOff: (s, t) => {
    s.zap(t, 330, 220, 0.09, { q: 14, c0: 4000, c1: 400, peak: 0.1, send: 0.1 });
    s.burst(t + 0.08, { f: 2500, q: 4, d: 0.005, peak: 0.05, send: 0 });
    return 0.3;
  },
  commOpen: (s, t) => {
    s.burst(t, { f: 2200, q: 0.8, d: 0.07, peak: 0.1, send: 0.05 });
    s.tone(t + 0.06, 2500, { peak: 0.07, r: 0.03, hold: 0.12, send: 0.1 });
    return 0.4;
  },
  commClose: (s, t) => {
    s.tone(t, 2475, { peak: 0.07, r: 0.03, hold: 0.12, send: 0.1 });
    s.burst(t + 0.15, { f: 2200, q: 0.8, d: 0.09, peak: 0.08, send: 0.05 });
    return 0.5;
  },
  info: (s, t) => {
    s.ping(t, 1318.5, { peak: 0.1, r: 0.5, ds: 0.55 });
    return 1.6;
  },
  brief: (s, t) => {
    s.burst(t, { f: 2200, q: 0.8, d: 0.1, peak: 0.07, send: 0.05 });
    s.data(t + 0.1, 0.35, { lo: 1200, hi: 2800, step: 0.03, peak: 0.035 });
    s.glideLine(t + 0.5, [659.25, 880, 1318.51], 0.15, { peak: 0.09, vib: 5.5, depth: 0.01 });
    s.ping(t + 1, 1760, { peak: 0.06, r: 0.7, ds: 0.5 });
    return 2.2;
  },
  warning: (s, t) => {
    for (const d of [0, 0.22, 0.44]) {
      s.tone(t + d, 739.99, {
        type: "triangle",
        lp: 2000,
        peak: 0.14,
        r: 0.12,
        hold: 0.03,
        send: 0.3,
      });
      s.tone(t + d, 1479.98, { peak: 0.05, r: 0.1, send: 0.3 });
    }
    s.tone(t, 98, { a: 0.05, peak: 0.2, r: 0.6, send: 0 });
    return 1.1;
  },
  critical: (s, t) => {
    for (let i = 0; i < 3; i++) {
      const at = t + i * 0.5;
      s.zap(at, 300, 750, 0.42, { q: 6, c0: 1500, c1: 3000, peak: 0.12, send: 0.25 });
      s.sub(at, 80, 45, 0.35, 0.3);
    }
    return 1.8;
  },
  breaker: (s, t) => {
    s.zap(t, 2400, 80, 0.5, { type: "square", q: 10, c0: 8000, c1: 150, peak: 0.12, send: 0.4 });
    s.crackle(t + 0.05, 0.5);
    s.sub(t + 0.4, 70, 35, 0.4, 0.6);
    s.ring(t + 0.45, 147, 61, { r: 0.8, peak: 0.1, send: 0.4 });
    return 1.6;
  },
  agentStart: (s, t, o) => motif(s, t, o.agent, "start"),
  agentDone: (s, t, o) => motif(s, t, o.agent, "done"),
  agentError: (s, t, o) => motif(s, t, o.agent, "error"),
};
