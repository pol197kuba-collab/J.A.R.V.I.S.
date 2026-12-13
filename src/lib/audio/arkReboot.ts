// Sound cues for Protocol: Ark Reboot — the engine's own sounds, so they follow
// the volume, the settings and the UI mode like every other cue.
import { audio } from "./AudioEngine";

/** Blackout: the core powers down. */
export function playRebootIntro() {
  audio.play("shutdown");
}

/** One module of the tour comes back (each a step higher on the radar). */
export function playClickBeep(step = 0) {
  audio.play("orbitStep", { index: step });
}

/** All systems online: the core re-ignites. */
export function playRebootOnline() {
  audio.play("ignition", { impactAt: 0.8 });
}
