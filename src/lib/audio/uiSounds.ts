// One listener for every button's sound, so a new module gets them for free.
//
// A click on an interactive element plays elementSfx() of it (click, toggle
// on/off from aria-pressed / aria-checked, or the element's data-sfx, "none" to
// silence it) — unless the click's own handler already played something more
// specific (a menu pick, a transition, "access granted"…): the sound waits for
// the end of the event dispatch and steps aside when audio.seq moved.
// Desktop pointers also get a faint tick on hover (setting "hover").

import { audio } from "./AudioEngine";
import { elementSfx, type ElementDesc } from "./sfx/sfxMap";

const INTERACTIVE =
  'button, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="menuitem"], [role="option"], a[href], summary, input[type="checkbox"], input[type="radio"]';

function describe(el: Element): ElementDesc {
  const input = el instanceof HTMLInputElement ? el : null;
  return {
    sfx: el.closest("[data-sfx]")?.getAttribute("data-sfx") ?? null,
    tag: el.tagName.toLowerCase(),
    role: el.getAttribute("role"),
    type: input?.type ?? null,
    pressed: el.getAttribute("aria-pressed"),
    ariaChecked: el.getAttribute("aria-checked"),
    inputChecked: input ? input.checked : null,
    disabled:
      el.getAttribute("aria-disabled") === "true" ||
      ((el instanceof HTMLButtonElement || el instanceof HTMLInputElement) && el.disabled),
  };
}

/** Installs the listeners on document; returns the uninstaller. */
export function installUiSounds(): () => void {
  if (typeof document === "undefined") return () => {};
  const canHover = window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;
  let hovered: Element | null = null;

  const onClick = (e: MouseEvent) => {
    const el = e.target instanceof Element ? e.target.closest(INTERACTIVE) : null;
    if (!el) return;
    const sfx = elementSfx(describe(el));
    if (!sfx) return;
    const seq = audio.seq;
    window.setTimeout(() => {
      if (audio.seq === seq) audio.play(sfx);
    }, 0);
  };

  const onOver = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const el = e.target instanceof Element ? e.target.closest(INTERACTIVE) : null;
    if (el === hovered) return;
    hovered = el;
    if (!el) return;
    const d = describe(el);
    if (d.disabled || d.sfx === "none") return;
    audio.play("tick");
  };

  document.addEventListener("click", onClick, true);
  if (canHover) document.addEventListener("pointerover", onOver, true);
  return () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("pointerover", onOver, true);
  };
}
