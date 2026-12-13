import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOUND_SETTINGS,
  SFX_NAMES,
  agentEvents,
  agentSnapshot,
  elementSfx,
  humState,
  isSfxName,
  notificationSfx,
  parseSoundSettings,
  sfxAllowed,
  transitionSfx,
} from "./sfxMap";
import { HUD_PACK } from "./hudPack";
import { TOWN_PACK } from "./townPack";

describe("packs", () => {
  it("both packs define every sound", () => {
    for (const n of SFX_NAMES) {
      expect(typeof HUD_PACK[n]).toBe("function");
      expect(typeof TOWN_PACK[n]).toBe("function");
    }
  });
});

describe("settings", () => {
  it("falls back to defaults for missing or broken storage", () => {
    expect(parseSoundSettings(null)).toEqual(DEFAULT_SOUND_SETTINGS);
    expect(parseSoundSettings("{nope")).toEqual(DEFAULT_SOUND_SETTINGS);
  });
  it("keeps the old three fields and fills the new ones", () => {
    const s = parseSoundSettings(JSON.stringify({ master: 0.3, hum: false, ui: true }));
    expect(s).toEqual({ ...DEFAULT_SOUND_SETTINGS, master: 0.3, hum: false });
  });
  it("clamps the volume", () => {
    expect(parseSoundSettings(JSON.stringify({ master: 4 })).master).toBe(1);
  });
  it("ui off silences every effect; categories switch their own", () => {
    const off = { ...DEFAULT_SOUND_SETTINGS, ui: false };
    expect(SFX_NAMES.some((n) => sfxAllowed(n, off))).toBe(false);
    const noCine = { ...DEFAULT_SOUND_SETTINGS, cinematic: false };
    expect(sfxAllowed("tunnel", noCine)).toBe(false);
    expect(sfxAllowed("click", noCine)).toBe(true);
    expect(sfxAllowed("tick", { ...DEFAULT_SOUND_SETTINGS, hover: false })).toBe(false);
    expect(sfxAllowed("agentDone", { ...DEFAULT_SOUND_SETTINGS, agents: false })).toBe(false);
    expect(sfxAllowed("brief", { ...DEFAULT_SOUND_SETTINGS, alerts: false })).toBe(false);
  });
});

describe("transitionSfx", () => {
  it("maps the 3D kinds and the fast / CSS fallbacks", () => {
    expect(transitionSfx("tunnel", false)).toBe("tunnel");
    expect(transitionSfx("tunnel", true)).toBe("fast");
    expect(transitionSfx("core-enter", true)).toBe("coreEnter");
    expect(transitionSfx("core-leave", false)).toBe("coreLeave");
    expect(transitionSfx(null, false)).toBe("fast");
  });
});

describe("elementSfx", () => {
  const btn = { tag: "button" };
  it("plain button clicks", () => expect(elementSfx(btn)).toBe("click"));
  it("disabled and data-sfx=none stay silent", () => {
    expect(elementSfx({ ...btn, disabled: true })).toBeNull();
    expect(elementSfx({ ...btn, sfx: "none" })).toBeNull();
  });
  it("data-sfx names a sound; unknown names fall through", () => {
    expect(elementSfx({ ...btn, sfx: "confirm" })).toBe("confirm");
    expect(elementSfx({ ...btn, sfx: "bogus" })).toBe("click");
  });
  it("aria-pressed before the click decides on / off", () => {
    expect(elementSfx({ ...btn, pressed: "false" })).toBe("toggleOn");
    expect(elementSfx({ ...btn, pressed: "true" })).toBe("toggleOff");
  });
  it("switches read aria-checked, inputs read the new checked state", () => {
    expect(elementSfx({ tag: "button", role: "switch", ariaChecked: "false" })).toBe("toggleOn");
    expect(elementSfx({ tag: "button", role: "switch", ariaChecked: "true" })).toBe("toggleOff");
    expect(elementSfx({ tag: "input", type: "checkbox", inputChecked: true })).toBe("toggleOn");
    expect(elementSfx({ tag: "input", type: "checkbox", inputChecked: false })).toBe("toggleOff");
  });
});

describe("agents", () => {
  const rows = [
    { slug: "jarvis", status: "idle", isEnabled: true },
    { slug: "metric", status: "busy", isEnabled: true },
    { slug: "forge", status: "idle", isEnabled: false },
  ];
  it("snapshots enabled agents only", () => {
    expect(agentSnapshot(rows)).toEqual({ jarvis: "idle", metric: "busy" });
    expect(agentSnapshot(undefined)).toEqual({});
  });
  it("the first snapshot is a baseline", () => {
    expect(agentEvents(null, { metric: "busy" })).toEqual([]);
  });
  it("start, done and error, errors first", () => {
    const ev = agentEvents(
      { jarvis: "idle", metric: "busy", shield: "busy", herald: "idle" },
      { jarvis: "busy", metric: "idle", shield: "error", herald: "idle" },
    );
    expect(ev[0]).toEqual({ agent: "shield", sfx: "agentError" });
    expect(ev).toContainEqual({ agent: "jarvis", sfx: "agentStart" });
    expect(ev).toContainEqual({ agent: "metric", sfx: "agentDone" });
    expect(ev).toHaveLength(3);
  });
  it("recovering from an error is not a finished task; new agents are silent", () => {
    expect(agentEvents({ shield: "error" }, { shield: "idle", insight: "busy" })).toEqual([]);
  });
  it("the hum counts busy agents and notices errors", () => {
    expect(humState({ a: "busy", b: "busy", c: "idle" })).toEqual({ load: 2, error: false });
    expect(humState({ a: "error" })).toEqual({ load: 0, error: true });
  });
});

describe("notificationSfx", () => {
  it("maps kinds by importance", () => {
    expect(notificationSfx("daily_brief", false)).toBe("brief");
    expect(notificationSfx("commute_alert", false)).toBe("warning");
    expect(notificationSfx("document_failed", true)).toBe("warning");
    expect(notificationSfx("document_ready", false)).toBe("info");
  });
});

describe("isSfxName", () => {
  it("accepts only known names", () => {
    expect(isSfxName("lockOn")).toBe(true);
    expect(isSfxName("nope")).toBe(false);
    expect(isSfxName(3)).toBe(false);
  });
});
