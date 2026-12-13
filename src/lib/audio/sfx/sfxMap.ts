// Which sound plays when. Pure: no Web Audio, no DOM — tested in sfxMap.test.ts.
//
// The sounds themselves live in hudPack.ts (sci-fi, theme "jarvis") and
// townPack.ts (8-bit, theme "town"); the engine picks the pack from the UI mode.

export const SFX_NAMES = [
  // start / login
  "ignition",
  "ignitionMin",
  "engage",
  "access",
  "denied",
  "shutdown",
  // module transitions
  "tunnel",
  "fast",
  "coreEnter",
  "coreLeave",
  // menus
  "menuOpen",
  "menuClose",
  "orbitStep",
  "orbitSweep",
  "lockOn",
  // buttons
  "tick",
  "click",
  "confirm",
  "deny",
  "toggleOn",
  "toggleOff",
  // voice
  "commOpen",
  "commClose",
  // alerts
  "info",
  "brief",
  "warning",
  "critical",
  "breaker",
  // agents
  "agentStart",
  "agentDone",
  "agentError",
] as const;

export type SfxName = (typeof SFX_NAMES)[number];

export type SfxOpts = {
  /** Agent slug for agentStart / agentDone / agentError / coreLeave. */
  agent?: string | null;
  /** Position of the node for orbitStep (0-based). */
  index?: number;
  /** Number of nodes for orbitSweep. */
  count?: number;
  /** Length of the matching animation, for transitions that follow it. */
  durationMs?: number;
  /** Seconds from now to the ignition flash (the impact lands on it). */
  impactAt?: number;
};

export type SfxCategory = "ui" | "cinematic" | "agents" | "alerts" | "hover";

const CATEGORY: Record<SfxName, SfxCategory> = {
  ignition: "cinematic",
  ignitionMin: "cinematic",
  engage: "cinematic",
  access: "ui",
  denied: "ui",
  shutdown: "cinematic",
  tunnel: "cinematic",
  fast: "cinematic",
  coreEnter: "cinematic",
  coreLeave: "cinematic",
  menuOpen: "cinematic",
  menuClose: "cinematic",
  orbitStep: "cinematic",
  orbitSweep: "cinematic",
  lockOn: "cinematic",
  tick: "hover",
  click: "ui",
  confirm: "ui",
  deny: "ui",
  toggleOn: "ui",
  toggleOff: "ui",
  commOpen: "ui",
  commClose: "ui",
  info: "alerts",
  brief: "alerts",
  warning: "alerts",
  critical: "alerts",
  breaker: "alerts",
  agentStart: "agents",
  agentDone: "agents",
  agentError: "agents",
};

export const sfxCategory = (name: SfxName): SfxCategory => CATEGORY[name];

export const isSfxName = (v: unknown): v is SfxName =>
  typeof v === "string" && (SFX_NAMES as readonly string[]).includes(v);

export type SoundSettings = {
  master: number;
  hum: boolean;
  /** Master switch for every effect (the hum has its own). */
  ui: boolean;
  cinematic: boolean;
  agents: boolean;
  alerts: boolean;
  hover: boolean;
};

export const DEFAULT_SOUND_SETTINGS: SoundSettings = {
  master: 0.55,
  hum: true,
  ui: true,
  cinematic: true,
  agents: true,
  alerts: true,
  hover: true,
};

/** Reads stored settings; anything missing or malformed falls back to the default. */
export function parseSoundSettings(raw: string | null): SoundSettings {
  const d = DEFAULT_SOUND_SETTINGS;
  if (!raw) return { ...d };
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    const flag = (k: keyof SoundSettings) => (typeof p[k] === "boolean" ? (p[k] as boolean) : d[k]);
    const master =
      typeof p.master === "number" && Number.isFinite(p.master)
        ? Math.min(1, Math.max(0, p.master))
        : d.master;
    return {
      master,
      hum: flag("hum") as boolean,
      ui: flag("ui") as boolean,
      cinematic: flag("cinematic") as boolean,
      agents: flag("agents") as boolean,
      alerts: flag("alerts") as boolean,
      hover: flag("hover") as boolean,
    };
  } catch {
    return { ...d };
  }
}

/** May this sound play under these settings? `ui` off silences every effect. */
export function sfxAllowed(name: SfxName, s: SoundSettings): boolean {
  if (!s.ui) return false;
  const c = CATEGORY[name];
  return c === "ui" ? true : s[c];
}

// ---- transitions -------------------------------------------------------------

export type TransitionKind = "tunnel" | "core-enter" | "core-leave";

/** The sound of a 3D module transition (or of the CSS fallback when kind is null). */
export function transitionSfx(kind: TransitionKind | null, fast: boolean): SfxName {
  if (kind === "core-enter") return "coreEnter";
  if (kind === "core-leave") return "coreLeave";
  if (kind === "tunnel" && !fast) return "tunnel";
  return "fast";
}

// ---- global button sounds ---------------------------------------------------

export type ElementDesc = {
  /** Value of data-sfx on the element or an ancestor: a sound name or "none". */
  sfx?: string | null;
  tag: string;
  role?: string | null;
  type?: string | null;
  /** aria-pressed BEFORE the click is handled ("true" | "false" | "mixed"). */
  pressed?: string | null;
  /** aria-checked BEFORE the click (role="switch" / "checkbox"). */
  ariaChecked?: string | null;
  /** input.checked AFTER the click (the browser flips it before dispatching). */
  inputChecked?: boolean | null;
  disabled?: boolean;
};

/** What a click on an interactive element sounds like (null = silence). */
export function elementSfx(el: ElementDesc): SfxName | null {
  if (el.disabled) return null;
  if (el.sfx === "none") return null;
  if (isSfxName(el.sfx)) return el.sfx;
  if (el.pressed === "true") return "toggleOff";
  if (el.pressed === "false") return "toggleOn";
  if (el.role === "switch" || el.role === "checkbox") {
    if (el.ariaChecked === "true") return "toggleOff";
    if (el.ariaChecked === "false") return "toggleOn";
  }
  if (el.tag === "input" && (el.type === "checkbox" || el.type === "radio")) {
    return el.inputChecked ? "toggleOn" : "toggleOff";
  }
  return "click";
}

// ---- agents -------------------------------------------------------------------

export type AgentState = "busy" | "error" | "idle";
export type AgentSnapshot = Readonly<Record<string, AgentState>>;
export type AgentSfxEvent = { agent: string; sfx: "agentStart" | "agentDone" | "agentError" };

type AgentRow = { slug: string; status: string; isEnabled?: boolean };

/** Every enabled agent (the core included) → its state. */
export function agentSnapshot(rows: readonly AgentRow[] | undefined): AgentSnapshot {
  const out: Record<string, AgentState> = {};
  for (const a of rows ?? []) {
    if (a.isEnabled === false) continue;
    out[a.slug] = a.status === "error" ? "error" : a.status === "busy" ? "busy" : "idle";
  }
  return out;
}

/**
 * Real state changes between two snapshots → motifs. The first snapshot of a
 * session (prev = null) is the baseline: nothing plays for runs already going.
 */
export function agentEvents(prev: AgentSnapshot | null, next: AgentSnapshot): AgentSfxEvent[] {
  if (!prev) return [];
  const out: AgentSfxEvent[] = [];
  for (const [agent, now] of Object.entries(next)) {
    const was = prev[agent];
    if (was === undefined || was === now) continue;
    if (now === "error") out.push({ agent, sfx: "agentError" });
    else if (now === "busy") out.push({ agent, sfx: "agentStart" });
    else if (was === "busy") out.push({ agent, sfx: "agentDone" });
  }
  // errors first: they matter most when only a few get played
  return out.sort((a, b) => Number(b.sfx === "agentError") - Number(a.sfx === "agentError"));
}

/** The hum follows the agents: how many work (0–6) and whether one failed. */
export function humState(s: AgentSnapshot): { load: number; error: boolean } {
  const v = Object.values(s);
  return {
    load: Math.min(6, v.filter((x) => x === "busy").length),
    error: v.includes("error"),
  };
}

// ---- notifications ------------------------------------------------------------

/** A notification's sound, by its kind (see notifyOwner callers). */
export function notificationSfx(kind: string, failed: boolean): SfxName {
  if (failed) return "warning";
  if (kind === "daily_brief") return "brief";
  if (kind === "commute_alert") return "warning";
  return "info";
}
