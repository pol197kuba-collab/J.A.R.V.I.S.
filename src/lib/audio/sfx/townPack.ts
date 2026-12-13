// The Town sound set (theme "town"): square-wave 8-bit, dry (no reverb).
// Approved in the sound lab as is. Events without a Town sound of their own
// borrow the closest one; agent starts and the hum stay silent in Town (its
// characters already talk in blips, see townBlips.ts).

import type { Synth } from "./synth";
import type { SfxName, SfxOpts } from "./sfxMap";

type Play = (s: Synth, t: number, o: SfxOpts) => number;

const sq = (s: Synth, t: number, f: number, r: number, hold = 0, peak = 0.05) =>
  s.tone(t, f, { type: "square", peak, r, hold, send: 0 });

const start: Play = (s, t) => {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
    sq(s, t + i * 0.09, f, i === 3 ? 0.3 : 0.07, 0.02, 0.06),
  );
  return 1;
};
const click: Play = (s, t) => {
  sq(s, t, 1046.5, 0.03);
  return 0.2;
};
const confirm: Play = (s, t) => {
  sq(s, t, 987.77, 0.04, 0.03);
  sq(s, t + 0.07, 1318.51, 0.2, 0.03);
  return 0.5;
};
const deny: Play = (s, t) => {
  sq(s, t, 196, 0.06, 0.03, 0.06);
  sq(s, t + 0.11, 185, 0.1, 0.03, 0.06);
  return 0.4;
};
const menu: Play = (s, t) => {
  [783.99, 987.77, 1174.66].forEach((f, i) => sq(s, t + i * 0.045, f, 0.05, 0, 0.045));
  return 0.4;
};
const travel: Play = (s, t) => {
  const o = s.osc("square", 220);
  const lfo = s.osc("sine", 18);
  const g = s.gain();
  o.frequency.setValueAtTime(220, t);
  o.frequency.exponentialRampToValueAtTime(880, t + 0.35);
  lfo.connect(s.gain(20)).connect(o.frequency);
  o.connect(g).connect(s.out(0, 0));
  s.env(g.gain, t, 0.01, 0.05, 0.35, 0.05);
  s.run(o, t, 0.45);
  s.run(lfo, t, 0.45);
  return 0.6;
};
const alarm: Play = (s, t) => {
  for (let i = 0; i < 6; i++) sq(s, t + i * 0.09, i % 2 ? 659.25 : 880, 0.05, 0.02);
  return 0.8;
};
const silent: Play = () => 0;

export const TOWN_PACK: Record<SfxName, Play> = {
  ignition: start,
  ignitionMin: start,
  engage: start,
  access: confirm,
  denied: deny,
  shutdown: (s, t) => {
    [1046.5, 783.99, 659.25, 523.25].forEach((f, i) =>
      sq(s, t + i * 0.1, f, i === 3 ? 0.3 : 0.07, 0.02, 0.06),
    );
    return 1;
  },
  tunnel: travel,
  fast: travel,
  coreEnter: travel,
  coreLeave: travel,
  menuOpen: menu,
  menuClose: click,
  orbitStep: click,
  orbitSweep: menu,
  lockOn: confirm,
  tick: silent,
  click,
  confirm,
  deny,
  toggleOn: click,
  toggleOff: click,
  commOpen: silent,
  commClose: silent,
  info: confirm,
  brief: start,
  warning: deny,
  critical: alarm,
  breaker: alarm,
  agentStart: silent,
  agentDone: confirm,
  agentError: deny,
};
