import { useEffect, useRef, useState } from "react";
import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";

import { AppSidebar } from "@/components/jarvis/AppSidebar";
import { BootSequence } from "@/components/jarvis/BootSequence";
import { BootSplash } from "@/components/jarvis/login-scene/BootSplash";
import { LandingPage } from "@/components/jarvis/login-scene/LandingPage";
import { createIntroBridge } from "@/components/jarvis/login-scene/introBridge";
import { LoginScene } from "@/components/jarvis/login-scene/LoginScene";
import { useQueryClient } from "@tanstack/react-query";
import { StarkLogin } from "@/components/jarvis/StarkLogin";
import { DashboardShell } from "@/components/jarvis/DashboardShell";
import { PhaseContext, type AppPhase } from "@/components/jarvis/PhaseContext";
import { TransitionProvider } from "@/components/jarvis/TransitionContext";
import { VoiceCommandProvider } from "@/components/jarvis/VoiceCommandContext";
import { SidebarProvider } from "@/components/ui/sidebar";
import { audio } from "@/lib/audio/AudioEngine";
import { installUiSounds } from "@/lib/audio/uiSounds";
import { supabase } from "@/integrations/supabase/client";
import { MODE_HOME, getUiMode, useUiMode } from "@/lib/theme/uiMode";
import { shouldUseIntro, type IntroMode } from "@/lib/theme/loginScene";
import { clearResumable, isResumable, markResumable } from "./sessionResume";

/** Seconds from the scene's ignite() to the peak of its flash (see arkFlash). */
const IGNITION_FLASH_S = 0.4;

// Suppress unused-import warning — kept so refactors don't drop the dep.
void AppSidebar;

/**
 * PhaseController owns the JARVIS boot → login → init → dashboard → shutdown
 * state machine. Split out of __root.tsx to keep the root file as a thin
 * routing shell.
 */
export function PhaseController() {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<AppPhase>("booting");
  const queryClient = useQueryClient();
  // 3D intro: decided on the client each time the app returns to "booting"
  // (null until then, so hydration matches the server markup). "landing" =
  // 3D landing page instead of the Engage screen, "login" = classic Engage but
  // 3D login + ignition (reduced motion), "off" = today's SVG + BootSequence.
  // Dropped to "off" for good if the scene fails to start.
  const [intro, setIntro] = useState<IntroMode | null>(null);
  // The landing page lingers 450 ms into the login screen so it can fade out.
  const [landingGone, setLandingGone] = useState(false);
  // Boot splash (the app's first frame, also server-rendered): "on" until the
  // intro is ready to take over, then it cross-fades out.
  const [splash, setSplash] = useState<"on" | "fading" | "off">("on");
  // The scene reported p = 1 (overlay gone, rendering stopped) — safe to unmount.
  const [sceneDone, setSceneDone] = useState(false);
  const introBridge = useRef(createIntroBridge());
  // Wznowienie po odświeżeniu: odczytane raz przy pierwszym starcie strony;
  // po dezaktywacji (powrót do „booting” w tej samej sesji) już nie.
  const resumeOnBoot = useRef<boolean | null>(null);
  const sceneActive = intro === "landing" || intro === "login";
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isPublicRoute = pathname === "/reset-password" || pathname.startsWith("/.lovable/oauth/");

  // Listen for auth state changes: if user signs out anywhere, drop to boot.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        clearResumable();
        setPhase("booting");
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // iOS / Safari autoplay policy: unlock AudioContext on the first real
  // user gesture. Until then, audio.* calls no-op silently (no warnings).
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (audio.isUnlocked()) return;
    const unlock = () => {
      audio.unlock();
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchstart", unlock);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    window.addEventListener("touchstart", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchstart", unlock);
    };
  }, []);

  // Every button's sound (one listener, see uiSounds.ts) and the sound set of
  // the UI mode: sci-fi for HUD, 8-bit for Town.
  useEffect(() => installUiSounds(), []);
  const uiMode = useUiMode();
  useEffect(() => audio.setPack(uiMode), [uiMode]);

  // shutdown → booting after the dissolve animation
  useEffect(() => {
    if (phase !== "shutdown") return;
    audio.stopHum();
    audio.playShutdown();
    void supabase.auth.signOut();
    const t = setTimeout(() => setPhase("booting"), 1600);
    return () => clearTimeout(t);
  }, [phase]);

  // DEV-only proof harness: lets the verification scripts seed the agents cache.
  useEffect(() => {
    if (import.meta.env.DEV) Reflect.set(window, "__queryClient", queryClient);
  }, [queryClient]);

  useEffect(() => {
    if (phase !== "booting") return;
    setSplash("on");
    setSceneDone(false);
    setLandingGone(false);
    if (resumeOnBoot.current === null) resumeOnBoot.current = isResumable();
    if (resumeOnBoot.current) {
      // Odświeżenie w trakcie pracy: przy ważnej sesji od razu pulpit na
      // bieżącym adresie (intro zostaje null, więc nic poza splashem nie
      // mignie); bez sesji — zwykły start. Idempotentne, więc podwójny
      // efekt w StrictMode niczego nie psuje.
      void supabase.auth.getSession().then(({ data }) => {
        resumeOnBoot.current = false;
        if (data.session) {
          setSplash((s) => (s === "on" ? "fading" : s));
          setPhase((cur) => (cur === "booting" ? "dashboard_active" : cur));
        } else {
          clearResumable();
          setIntro(shouldUseIntro());
        }
      });
      return;
    }
    setIntro(shouldUseIntro());
  }, [phase]);

  // Classic paths have nothing to wait for: fade the splash as soon as the mode is
  // known. The 3D landing fades it from LoginScene's onReady (first 3D frame on
  // screen); the 10 s cap covers a three.js chunk that never arrives.
  useEffect(() => {
    if (phase !== "booting" || intro === null) return;
    if (intro !== "landing") {
      setSplash((s) => (s === "on" ? "fading" : s));
      return;
    }
    const t = setTimeout(() => setSplash((s) => (s === "on" ? "fading" : s)), 10000);
    return () => clearTimeout(t);
  }, [phase, intro]);

  useEffect(() => {
    if (splash !== "fading") return;
    const t = setTimeout(() => setSplash("off"), 600);
    return () => clearTimeout(t);
  }, [splash]);

  useEffect(() => {
    if (phase !== "login_screen") return;
    const t = setTimeout(() => setLandingGone(true), 450);
    return () => clearTimeout(t);
  }, [phase]);

  // Arc Core ignition replaces the 10 s BootSequence "init". The charge rises
  // from the moment the scene ignites and the impact lands on its flash
  // (arkFlash peaks IGNITION_FLASH_S in); reduced motion gets the soft version.
  useEffect(() => {
    if (phase !== "initializing" || !sceneActive) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) audio.play("ignitionMin");
    else audio.play("ignition", { impactAt: IGNITION_FLASH_S });
  }, [phase, sceneActive]);

  // Safety net: the scene normally reports P_LIVE itself (~1.4 s). If it never
  // does (hidden tab, stalled rAF), don't leave the user on a black screen.
  useEffect(() => {
    if (phase !== "initializing" || !sceneActive) return;
    const t = setTimeout(() => setPhase("transition_to_dashboard"), 8000);
    return () => clearTimeout(t);
  }, [phase, sceneActive]);

  // transition_to_dashboard → dashboard_active
  useEffect(() => {
    if (phase !== "transition_to_dashboard") return;
    const t = setTimeout(() => setPhase("dashboard_active"), 1400);
    return () => clearTimeout(t);
  }, [phase]);

  // Ambient reactor hum while the dashboard is active
  useEffect(() => {
    if (phase === "dashboard_active") audio.startHum();
    else audio.stopHum();
  }, [phase]);

  // Pulpit aktywny → przeładowanie tej karty wraca na otwartą stronę
  // (sessionResume.ts); dezaktywacja to wyjście z aplikacji.
  useEffect(() => {
    if (phase === "dashboard_active") markResumable();
    if (phase === "shutdown") {
      clearResumable();
      resumeOnBoot.current = false;
    }
  }, [phase]);

  // Public routes bypass the whole phase machine. This early return MUST sit
  // below every hook above: hooks have to run in the same order on every
  // render, and a pre-hook return would crash React ("rendered fewer hooks
  // than expected") the moment navigation crosses the public/app boundary.
  // The effects above are all safe no-ops on public routes — each one gates
  // on phase or events internally.
  if (isPublicRoute) {
    return <Outlet />;
  }

  const showDashboardShell =
    phase === "transition_to_dashboard" || phase === "dashboard_active" || phase === "shutdown";

  // One stable <LoginScene> from the landing page (booting) through the login
  // screen and the ignition; it outlives the phase changes until it reports
  // p = 1 (never remounts: the phase prop drives its modes).
  const showScene =
    sceneActive &&
    !sceneDone &&
    ((intro === "landing" && phase === "booting") ||
      phase === "login_screen" ||
      phase === "initializing" ||
      phase === "transition_to_dashboard" ||
      phase === "dashboard_active");
  const showLanding =
    intro === "landing" && !landingGone && (phase === "booting" || phase === "login_screen");

  const engage = () => {
    setSceneDone(false);
    setPhase("login_screen");
  };

  return (
    <PhaseContext.Provider value={{ phase, setPhase }}>
      {phase === "booting" && splash !== "off" && <BootSplash fading={splash === "fading"} />}
      {phase === "booting" && intro !== null && intro !== "landing" && (
        <BootSequence key="engage" mode="engage" onEngage={engage} />
      )}
      {showScene && (
        <LoginScene
          key="login-scene"
          mode={intro === "landing" ? "landing" : "login"}
          phase={phase}
          bridge={introBridge}
          onLive={() =>
            setPhase((cur) => (cur === "initializing" ? "transition_to_dashboard" : cur))
          }
          onDone={() => setSceneDone(true)}
          onReady={() => setSplash((s) => (s === "on" ? "fading" : s))}
          onUnavailable={() => setIntro("off")}
        />
      )}
      {showLanding && (
        <LandingPage bridge={introBridge} leaving={phase !== "booting"} onEngage={engage} />
      )}
      {phase === "login_screen" && (
        <StarkLogin
          sceneActive={sceneActive}
          onGranted={() => {
            void navigate({ to: MODE_HOME[getUiMode()] });
            if (sceneActive) {
              // warm the agent list: real names and statuses for the ignition labels / node count
              void queryClient.prefetchQuery({
                queryKey: ["agents", "list"],
                queryFn: async () => (await import("@/lib/agents/runtime.functions")).listAgents(),
              });
            }
            setPhase("initializing");
          }}
        />
      )}
      {phase === "initializing" && !sceneActive && (
        <BootSequence
          key="init"
          mode="init"
          onComplete={() => setPhase("transition_to_dashboard")}
          onSkip={() => setPhase("transition_to_dashboard")}
        />
      )}
      {showDashboardShell && (
        <TransitionProvider>
          <SidebarProvider defaultOpen={false}>
            <VoiceCommandProvider>
              <DashboardShell phase={phase} onShutdown={() => setPhase("shutdown")} />
            </VoiceCommandProvider>
          </SidebarProvider>
        </TransitionProvider>
      )}
    </PhaseContext.Provider>
  );
}
