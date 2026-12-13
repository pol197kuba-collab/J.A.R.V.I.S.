// The reactor hum (HUD only): a ship's engine room — a low detuned-saw drone
// through a breathing resonant filter, a sub, comb-filtered "ventilation" and,
// while agents work, faint data chatter. More agents busy → brighter, faster;
// an agent in error → beating, tremolo and crackle. Ported from the sound lab.

import type { Synth } from "./synth";

export type HumVoice = {
  /** load = agents busy (0–6), error = any agent failed. */
  set(load: number, error: boolean): void;
  /** Duck under J.A.R.V.I.S.'s voice. */
  duck(on: boolean): void;
  stop(): void;
};

const BASE = [55, 55.4, 82.4, 110.3];

export function startHum(s: Synth): HumVoice {
  const t = s.now;
  const vca = s.gain(1);
  const duck = s.gain(1);
  const g = s.gain();
  const l = s.filter("lowpass", 220, 6);
  const saws = BASE.map((f) => {
    const o = s.osc("sawtooth", f);
    o.connect(l);
    return o;
  });
  l.connect(s.gain(0.25)).connect(g);
  const sub = s.osc("sine", 55);
  sub.connect(s.gain(0.5)).connect(g);
  const lfo = s.osc("sine", 0.11);
  const lfoDepth = s.gain(80);
  lfo.connect(lfoDepth).connect(l.frequency);
  // ventilation: band-passed noise through a short comb
  const n = s.noise();
  const sum = s.gain(1);
  const dl = s.c.createDelay(0.05);
  dl.delayTime.value = 0.0091;
  const vent = s.gain(0.012);
  n.connect(s.filter("bandpass", 600, 0.5)).connect(sum);
  sum.connect(dl).connect(s.gain(0.7)).connect(sum);
  sum.connect(vent).connect(g);
  // error colour: a beating saw and tremolo
  const bad = s.osc("sawtooth", 58.3);
  const badG = s.gain(0);
  bad.connect(s.filter("lowpass", 300)).connect(badG).connect(g);
  const trem = s.osc("sine", 7);
  const tremG = s.gain(0);
  trem.connect(tremG).connect(vca.gain);

  g.connect(vca)
    .connect(duck)
    .connect(s.out(0, 0.2, 0.05));
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12, t + 1.5);
  const all = [...saws, sub, lfo, n, trem, bad];
  for (const o of all) o.start(t);

  let chatter: ReturnType<typeof setInterval> | null = null;
  let crackle: ReturnType<typeof setInterval> | null = null;
  const clear = () => {
    if (chatter) clearInterval(chatter);
    if (crackle) clearInterval(crackle);
    chatter = crackle = null;
  };

  return {
    set(load, error) {
      const k = Math.max(0, Math.min(6, load)) / 6;
      const tt = s.now;
      l.frequency.setTargetAtTime(220 + k * 900, tt, 0.4);
      l.Q.setTargetAtTime(6 + k * 4, tt, 0.4);
      lfo.frequency.setTargetAtTime(0.11 + k * 0.6, tt, 0.5);
      lfoDepth.gain.setTargetAtTime(80 + k * 300, tt, 0.5);
      vent.gain.setTargetAtTime(0.012 + k * 0.02, tt, 0.5);
      saws.forEach((o, i) => o.frequency.setTargetAtTime(BASE[i] * (1 + k * 0.03), tt, 0.6));
      badG.gain.setTargetAtTime(error ? 0.3 : 0, tt, 0.3);
      tremG.gain.setTargetAtTime(error ? 0.35 : 0, tt, 0.3);
      clear();
      if (load > 0)
        chatter = setInterval(
          () => {
            if (Math.random() < 0.25 + k * 0.5)
              s.data(s.now, 0.12 + Math.random() * 0.25, {
                lo: 1500,
                hi: 4000,
                step: 0.03,
                peak: 0.012 + k * 0.015,
                spread: 0.9,
              });
          },
          900 - k * 500,
        );
      if (error)
        crackle = setInterval(() => {
          if (Math.random() < 0.5)
            s.burst(s.now, {
              type: "highpass",
              f: 3000,
              q: 0.7,
              d: 0.01 + Math.random() * 0.02,
              peak: 0.05 + Math.random() * 0.06,
              pan: Math.random() * 1.6 - 0.8,
              send: 0.2,
            });
        }, 180);
    },
    duck(on) {
      duck.gain.setTargetAtTime(on ? 0.25 : 1, s.now, on ? 0.08 : 0.4);
    },
    stop() {
      clear();
      const tt = s.now;
      g.gain.cancelScheduledValues(tt);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), tt);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.6);
      for (const o of all) o.stop(tt + 0.7);
    },
  };
}
