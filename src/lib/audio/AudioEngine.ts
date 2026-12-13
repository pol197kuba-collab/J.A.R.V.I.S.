// Web Audio engine for the J.A.R.V.I.S. UI sounds.
// Everything is generated procedurally — no audio assets. The sounds live in
// sfx/hudPack.ts (sci-fi, HUD) and sfx/townPack.ts (8-bit, Town); which one
// plays follows the UI mode. sfx/sfxMap.ts decides what plays when.
//
// Signal chain:  voices → bus → compressor → master gain → limiter → out
//                voices → reverb send (generated hall IR) ─┘
//                voices → delay send (ping-pong, radar echoes) ─┘

import { HUD_PACK } from "./sfx/hudPack";
import { TOWN_PACK } from "./sfx/townPack";
import { startHum, type HumVoice } from "./sfx/hum";
import { Synth } from "./sfx/synth";
import {
  parseSoundSettings,
  sfxAllowed,
  type SfxName,
  type SfxOpts,
  type SoundSettings,
} from "./sfx/sfxMap";

export type { SfxName, SfxOpts, SoundSettings } from "./sfx/sfxMap";
export type SoundPack = "hud" | "town";

const STORAGE_KEY = "jarvis.audio";
/** The same sound twice within this window plays once (a click + its handler). */
const DEDUP_MS = 45;
/** Hover ticks no closer than this. */
const TICK_GAP_MS = 60;

function loadSettings(): SoundSettings {
  if (typeof window === "undefined") return parseSoundSettings(null);
  try {
    return parseSoundSettings(localStorage.getItem(STORAGE_KEY));
  } catch {
    return parseSoundSettings(null);
  }
}

class Engine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private synth: Synth | null = null;
  private hum: HumVoice | null = null;
  private humWanted = false;
  private humLoad = 0;
  private humError = false;
  private ducked = false;
  private pack: SoundPack = "hud";
  private last = new Map<SfxName, number>();
  private listeners = new Set<(s: SoundSettings) => void>();
  // iOS Safari & Chrome autoplay policy: AudioContext can only be created
  // (without warnings) inside a user gesture. Stay silent until unlock().
  private unlocked = false;
  settings: SoundSettings = loadSettings();
  /** Bumped on every sound played — lets the global click sound step aside. */
  seq = 0;

  /** Call from a click / keydown handler to permit audio playback. */
  unlock() {
    this.unlocked = true;
    this.ensure();
    this.refreshHum();
  }

  isUnlocked() {
    return this.unlocked;
  }

  subscribe(fn: (s: SoundSettings) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setSettings(patch: Partial<SoundSettings>) {
    this.settings = { ...this.settings, ...patch };
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
      } catch {
        // ignore (private mode / disabled storage)
      }
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.settings.master, this.ctx.currentTime, 0.05);
    }
    this.refreshHum();
    this.listeners.forEach((l) => l(this.settings));
  }

  /** HUD (sci-fi) or Town (8-bit). Town has no hum. */
  setPack(pack: SoundPack) {
    if (pack === this.pack) return;
    this.pack = pack;
    this.refreshHum();
  }

  /** Lazily create the context and the buses inside a user gesture. */
  private ensure(): AudioContext | null {
    if (typeof window === "undefined") return null;
    // Block any background audio until the user has interacted at least once.
    if (!this.unlocked) return null;
    if (!this.ctx) {
      const Ctx =
        (window.AudioContext as typeof AudioContext) ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
      this.build(this.ctx);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  private build(ctx: AudioContext) {
    const bus = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 14;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.004;
    comp.release.value = 0.25;
    const master = ctx.createGain();
    master.gain.value = this.settings.master;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -2;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.001;
    lim.release.value = 0.08;
    bus.connect(comp).connect(master).connect(lim).connect(ctx.destination);

    // hall reverb: pre-delay → high-pass → convolver with a generated, darkening IR
    const rev = ctx.createGain();
    const pre = ctx.createDelay(0.2);
    pre.delayTime.value = 0.03;
    const rhp = ctx.createBiquadFilter();
    rhp.type = "highpass";
    rhp.frequency.value = 180;
    const conv = ctx.createConvolver();
    conv.buffer = hallImpulse(ctx, 3.4);
    const ret = ctx.createGain();
    ret.gain.value = 0.77;
    rev.connect(pre).connect(rhp).connect(conv).connect(ret).connect(bus);

    // ping-pong delay: left .27 s ↔ right .41 s, darkening feedback
    const dly = ctx.createGain();
    const dl = ctx.createDelay(1);
    const dr = ctx.createDelay(1);
    dl.delayTime.value = 0.27;
    dr.delayTime.value = 0.41;
    const dlp = ctx.createBiquadFilter();
    dlp.type = "lowpass";
    dlp.frequency.value = 2800;
    const fb1 = ctx.createGain();
    const fb2 = ctx.createGain();
    fb1.gain.value = 0.42;
    fb2.gain.value = 0.42;
    dly.connect(dl);
    dl.connect(fb1).connect(dlp).connect(dr);
    dr.connect(fb2).connect(dl);
    if (typeof ctx.createStereoPanner === "function") {
      const pl = ctx.createStereoPanner();
      const pr = ctx.createStereoPanner();
      pl.pan.value = -0.8;
      pr.pan.value = 0.8;
      dl.connect(pl).connect(bus);
      dr.connect(pr).connect(bus);
    } else {
      dl.connect(bus);
      dr.connect(bus);
    }

    this.master = master;
    this.synth = new Synth({ ctx, bus, rev, dly });
  }

  /** Expose context for shared analyser nodes (mic hook). */
  getContext(): AudioContext | null {
    return this.ensure();
  }

  /** Plays a sound from the current pack, if settings allow. Returns its length (s). */
  play(name: SfxName, opts: SfxOpts = {}): number {
    if (!sfxAllowed(name, this.settings)) return 0;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const prev = this.last.get(name) ?? -Infinity;
    if (now - prev < (name === "tick" ? TICK_GAP_MS : DEDUP_MS)) return 0;
    this.ensure();
    const s = this.synth;
    if (!s) return 0;
    this.last.set(name, now);
    this.seq++;
    const pack = this.pack === "town" ? TOWN_PACK : HUD_PACK;
    try {
      return pack[name](s, s.now + 0.01, opts);
    } catch {
      return 0; // a sound must never break the UI
    }
  }

  // ---- hum ---------------------------------------------------------------------
  startHum() {
    this.humWanted = true;
    this.refreshHum();
  }

  stopHum() {
    this.humWanted = false;
    this.refreshHum();
  }

  /** The hum follows the agents: how many work and whether one failed. */
  setHumState(load: number, error: boolean) {
    this.humLoad = load;
    this.humError = error;
    this.hum?.set(load, error);
  }

  /** Lower the hum while J.A.R.V.I.S. speaks. */
  duck(on: boolean) {
    this.ducked = on;
    this.hum?.duck(on);
  }

  private refreshHum() {
    const want = this.humWanted && this.settings.hum && this.pack === "hud" && this.unlocked;
    if (want && !this.hum) {
      this.ensure();
      if (!this.synth) return;
      this.hum = startHum(this.synth);
      this.hum.set(this.humLoad, this.humError);
      if (this.ducked) this.hum.duck(true);
    } else if (!want && this.hum) {
      this.hum.stop();
      this.hum = null;
    }
  }

  // ---- named shortcuts (kept for existing call sites) ------------------------------
  playClick() {
    this.play("click");
  }
  playAccessGranted() {
    this.play("access");
  }
  playAccessDenied() {
    this.play("denied");
  }
  playEngage() {
    this.play("engage");
  }
  playBoot() {
    this.play("ignition");
  }
  playShutdown() {
    this.play("shutdown");
  }

  /** A quiet square-wave blip — Agent Town's speech sound (see townBlips.ts). */
  playBlip(freq: number, dur = 0.045, peak = 0.035) {
    if (!this.settings.ui || !this.unlocked) return;
    this.ensure();
    this.synth?.tone(this.synth.now, freq, { type: "square", peak, r: dur, send: 0 });
  }
}

/** A stereo hall impulse: noise that darkens and decays (no asset needed). */
function hallImpulse(ctx: AudioContext, sec: number): AudioBuffer {
  const r = ctx.sampleRate;
  const n = Math.floor(r * sec);
  const b = ctx.createBuffer(2, n, r);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let s = 0;
    for (let i = 0; i < n; i++) {
      const x = i / n;
      s += (Math.random() * 2 - 1 - s) * (0.9 - 0.75 * x);
      d[i] = s * (1 - x) ** 2.4 * (i < r * 0.004 ? i / (r * 0.004) : 1);
    }
  }
  return b;
}

export const audio = new Engine();
