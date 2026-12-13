import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";

import {
  ModuleTransitionLayer,
  type ModuleTransitionHandle,
} from "@/components/jarvis/module-transition/ModuleTransitionLayer";
// Type-only: erased at build, so three.js never reaches the main bundle.
import type { MenuControl } from "@/components/jarvis/module-transition/createTransitionScene";
import {
  PAGE_IN,
  PAGE_OUT,
  JARVIS_PATH,
  MODULE_AGENT,
  isFastJump,
  pickKind,
  transitionDuration,
} from "@/components/jarvis/module-transition/transitionMath";
import { MODULE_ITEMS } from "@/components/jarvis/modules";
import { hasWebGl, isLoginSceneEnabled } from "@/lib/theme/loginScene";
import { useUiMode } from "@/lib/theme/uiMode";
import { audio } from "@/lib/audio/AudioEngine";
import { transitionSfx } from "@/lib/audio/sfx/sfxMap";

/**
 * "dematerialize" / "scan" / "materialize": the classic CSS transition (Town,
 * no WebGL, reduced motion, intro switch off, or the 3D layer not loaded yet).
 * "tunnel-out" / "core-out" / "enter-3d": the 3D module transitions — the old page
 * leaves, the overlay flies, the new page enters.
 */
export type RouteTransition =
  | "idle"
  | "dematerialize"
  | "scan"
  | "materialize"
  | "tunnel-out"
  | "core-out"
  | "enter-3d";

/** How a navigation went: the 3D overlay, the CSS fallback, or not at all (busy / same page). */
export type TransitionStart = "3d" | "css" | false;

type Ctx = {
  transition: RouteTransition;
  isTransitioning: boolean;
  startTransition: (path: string, opts?: { fromMenu?: boolean }) => TransitionStart;
  /** The 3D orbit menu, when the 3D layer is on and loaded (else the flat menu is used). */
  menu3d: () => MenuControl | null;
  /** 3D is on for this browser: intro switch, HUD skin, WebGL, motion allowed. */
  can3d: boolean;
  /** The desktop menu is open (the 3D world settles on the core). */
  menuFocus: (on: boolean) => void;
  /** CSS durations of the page leaving / entering during a 3D transition, ms. */
  pageTiming: { out: number; in: number };
};

const TransitionCtx = createContext<Ctx>({
  transition: "idle",
  isTransitioning: false,
  startTransition: () => false,
  menu3d: () => null,
  can3d: false,
  menuFocus: () => {},
  pageTiming: { out: 0, in: 0 },
});

export function useRouteTransition() {
  return useContext(TransitionCtx);
}

export function TransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const [transition, setTransition] = useState<RouteTransition>("idle");
  const [pageTiming, setPageTiming] = useState({ out: 0, in: 0 });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const layer = useRef<ModuleTransitionHandle>(null);
  const lastEnd = useRef(0);
  const uiMode = useUiMode();
  // 3D transitions: same switch as the 3D intro, HUD skin, WebGL, motion allowed
  const [can3d, setCan3d] = useState(false);
  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    setCan3d(isLoginSceneEnabled() && uiMode === "hud" && !reduced && hasWebGl());
  }, [uiMode]);

  const clearTimers = () => {
    timers.current.forEach((t) => clearTimeout(t));
    timers.current = [];
  };

  useEffect(() => () => clearTimers(), []);

  // Load every module's code in idle time after the dashboard is up, so a jump
  // never imports + compiles a route chunk in the middle of a flight (the
  // modules have no loaders: this fetches code only, no data).
  useEffect(() => {
    let cancelled = false;
    const urls = MODULE_ITEMS.map((m) => m.url);
    const idle =
      typeof window.requestIdleCallback === "function"
        ? (fn: () => void) => window.requestIdleCallback(fn, { timeout: 2000 })
        : (fn: () => void) => window.setTimeout(fn, 200);
    const next = () => {
      const url = urls.shift();
      if (cancelled || !url) return;
      void router
        .preloadRoute({ to: url })
        .catch(() => undefined)
        .finally(() => idle(next));
    };
    const start = window.setTimeout(() => idle(next), 2500);
    return () => {
      cancelled = true;
      window.clearTimeout(start);
    };
  }, [router]);

  const startTransition = useCallback(
    (path: string, opts?: { fromMenu?: boolean }): TransitionStart => {
      if (transition !== "idle") return false;
      if (path === pathname) return false;
      // the target's code starts loading at take-off, not at the route swap
      void router.preloadRoute({ to: path }).catch(() => undefined);
      const l = layer.current;
      if (can3d && l?.ready()) {
        // from the orbit menu the camera is already inside a node: no Arc Core
        // flight out of /jarvis, the tunnel (or the core, for /jarvis) follows
        const kind = opts?.fromMenu
          ? path === JARVIS_PATH
            ? "core-enter"
            : "tunnel"
          : pickKind(pathname, path);
        const now = performance.now();
        const fast = isFastJump(now, lastEnd.current);
        const durationMs = transitionDuration(kind, fast);
        setPageTiming({
          out: Math.round(durationMs * PAGE_OUT[kind]),
          in: Math.round(durationMs * PAGE_IN[kind]),
        });
        const started = l.play({
          kind,
          from: pathname,
          to: path,
          durationMs,
          coverStart: opts?.fromMenu,
          onSwap: () => {
            void router.navigate({ to: path });
            setTransition("enter-3d");
          },
          onDone: () => {
            lastEnd.current = performance.now();
            setTransition("idle");
          },
        });
        if (started) {
          audio.play(transitionSfx(kind, fast), { durationMs, agent: MODULE_AGENT[path] ?? null });
          setTransition(kind === "tunnel" ? "tunnel-out" : "core-out");
          return "3d";
        }
      }
      setTransition("dematerialize");
      audio.play(transitionSfx(null, true));
      timers.current.push(
        setTimeout(() => {
          router.navigate({ to: path });
          setTransition("scan");
        }, 550),
      );
      timers.current.push(setTimeout(() => setTransition("materialize"), 1000));
      timers.current.push(setTimeout(() => setTransition("idle"), 1850));
      return "css";
    },
    [transition, pathname, router, can3d],
  );

  const menu3d = useCallback(() => (can3d ? (layer.current?.menu() ?? null) : null), [can3d]);
  const menuFocus = useCallback((on: boolean) => layer.current?.focus(on), []);

  return (
    <TransitionCtx.Provider
      value={{
        transition,
        isTransitioning: transition !== "idle",
        startTransition,
        menu3d,
        can3d,
        menuFocus,
        pageTiming,
      }}
    >
      {children}
      <ModuleTransitionLayer ref={layer} enabled={can3d} />
    </TransitionCtx.Provider>
  );
}

export function useHudNavigate() {
  const { startTransition, isTransitioning } = useRouteTransition();
  return { go: startTransition, isTransitioning };
}
