import { PushTestButton } from "@/components/jarvis/orders/PushTestButton";
import { BriefDelivery } from "@/components/jarvis/brief/BriefDelivery";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { HudPanel } from "@/components/jarvis/HudPanel";
import { UiModeSettings } from "@/components/jarvis/UiModeSettings";
import { PushToggle } from "@/components/jarvis/orders/PushToggle";
import { BriefScheduleControls } from "@/components/jarvis/brief/BriefScheduleControls";
import { ApiKeysSection } from "@/components/jarvis/settings/ApiKeysSection";
import { WidgetKeyPanel } from "@/components/jarvis/settings/WidgetKeyPanel";
import { AgentToolsSummary } from "@/components/jarvis/agents/AgentToolsSummary";
import { CommuteSettingsPanel } from "@/components/jarvis/commute/CommuteSettingsPanel";
import { useAudioSettings } from "@/lib/audio/useAudioSettings";
import { audio } from "@/lib/audio/AudioEngine";
import { useServerFn } from "@tanstack/react-start";
import {
  getUserSettings,
  updateUserSettings,
  type UserSettings,
} from "@/lib/agents/runtime.functions";
import { setServerKeyLinked } from "@/lib/ai/jarvisBrain";
import { useHudNavigate } from "@/components/jarvis/TransitionContext";
import { AGENT_SLUGS } from "@/lib/constants/agentSlugs";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "keys", label: "Klucze API" },
  { id: "jarvis", label: "J.A.R.V.I.S." },
  { id: "commute", label: "Dojazd" },
  { id: "notifications", label: "Powiadomienia" },
  { id: "look", label: "Wygląd i dźwięk" },
] as const;
type TabId = (typeof TABS)[number]["id"];
const TAB_LS_KEY = "jarvis_settings_tab";

const toggleClass =
  "font-display shrink-0 border border-primary/60 px-3 py-1 text-[10px] uppercase tracking-widest disabled:opacity-40";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "JARVIS // Settings" },
      { name: "description", content: "Configure the JARVIS personal AI assistant." },
    ],
  }),
  component: Settings,
});

function Settings() {
  const [tab, setTab] = useState<TabId>("keys");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(TAB_LS_KEY);
      if (TABS.some((t) => t.id === saved)) setTab(saved as TabId);
    } catch {
      /* ignore */
    }
  }, []);
  const pickTab = (id: TabId) => {
    audio.playClick();
    setTab(id);
    try {
      window.localStorage.setItem(TAB_LS_KEY, id);
    } catch {
      /* ignore */
    }
  };

  // Czy serwer ma klucz Gemini — dla komunikatu „rdzeń offline” w czacie.
  // null = jeszcze nie wiadomo; wtedy nie ruszamy zapamiętanej wartości.
  // Czat zawsze idzie przez serwer (plan naprawczy, etap 5, A8).
  const [geminiLinked, setGeminiLinked] = useState<boolean | null>(null);
  useEffect(() => {
    if (geminiLinked !== null) setServerKeyLinked(geminiLinked);
  }, [geminiLinked]);

  return (
    <div className="space-y-6 p-6">
      <HudPanel index={0} title="CONFIGURATION // CORE" className="p-5">
        <h1 className="font-display mt-2 text-2xl font-bold tracking-[0.18em]">USTAWIENIA</h1>
        <div
          role="tablist"
          aria-label="Sekcje ustawień"
          className="mt-4 flex flex-wrap gap-1 rounded-2xl border border-primary/30 bg-primary/[0.04] p-1"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => pickTab(t.id)}
              className={cn(
                "font-display rounded-xl px-3 py-1.5 text-[10px] uppercase tracking-[0.2em] transition-colors",
                tab === t.id
                  ? "bg-primary text-primary-foreground"
                  : "text-primary/70 hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </HudPanel>

      {/* Klucze ładujemy zawsze — sekcja J.A.R.V.I.S. potrzebuje wiedzieć,
          czy serwer ma klucz Gemini. */}
      <div hidden={tab !== "keys"}>
        <ApiKeysSection onGeminiLinked={setGeminiLinked} />
      </div>
      {tab === "jarvis" && <JarvisSection />}
      {tab === "commute" && <CommuteSettingsPanel onGoToKeys={() => pickTab("keys")} />}
      {tab === "notifications" && <NotificationsSection />}
      {tab === "look" && <LookSection />}
    </div>
  );
}

function JarvisSection() {
  const { go } = useHudNavigate();
  const openAgentHub = () => {
    audio.playClick();
    go("/agent-hub");
  };
  const fetchSettings = useServerFn(getUserSettings);
  const persistSettings = useServerFn(updateUserSettings);
  const [prefs, setPrefs] = useState<UserSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    fetchSettings()
      .then(setPrefs)
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : "Nie udało się wczytać."));
  }, [fetchSettings]);

  const updatePref = async (patch: Partial<UserSettings>) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const next = await persistSettings({ data: patch });
      setPrefs(next);
      // Notify live consumers (VoiceCommandContext reads wake_word_enabled)
      // so the change applies without a page reload.
      window.dispatchEvent(new CustomEvent("jarvis:prefs-updated"));
      audio.playClick();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <HudPanel index={1} title="ROZMOWA" className="p-5">
        <div className="mt-4 space-y-4">
          <div className="min-w-0">
            <p className="text-sm text-foreground">Model J.A.R.V.I.S.-a i agentów</p>
            {/* Jedno źródło: model każdego agenta ustawia się w Agent Hub
                (decyzja właściciela 2026-11-13). Wcześniej tu był „model
                domyślny”, który nie działał dla agentów z własnym modelem. */}
            <p className="text-xs text-muted-foreground">
              Ustawiasz w Agent Hub, osobno dla każdego agenta.
            </p>
            <button
              type="button"
              onClick={openAgentHub}
              className="font-display mt-2 border-b border-primary/60 pb-0.5 text-[10px] uppercase tracking-[0.25em] text-primary hover:text-foreground"
            >
              Agent Hub →
            </button>
          </div>
          <div className="flex items-start justify-between gap-4 border-t border-primary/20 pt-3">
            <div className="min-w-0">
              <p className="text-sm text-foreground">Język odpowiedzi głosowych</p>
              <p className="text-xs text-muted-foreground">Auto = język Twojej wiadomości.</p>
            </div>
            <div className="flex gap-2">
              {(["auto", "en", "pl"] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  disabled={busy || !prefs}
                  onClick={() => updatePref({ voiceLanguage: lang })}
                  className={toggleClass}
                  style={{
                    color:
                      prefs?.voiceLanguage === lang ? "var(--primary)" : "var(--muted-foreground)",
                  }}
                >
                  {lang}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-start justify-between gap-4 border-t border-primary/20 pt-3">
            <div className="min-w-0">
              <p className="text-sm text-foreground">Słowo „Jarvis" na start</p>
              <p className="text-xs text-muted-foreground">
                ON: potrzebne tylko do rozpoczęcia rozmowy, potem 20 s na kontynuację. OFF: słucha
                zawsze.
              </p>
            </div>
            <button
              type="button"
              disabled={busy || !prefs}
              onClick={() => updatePref({ wakeWordEnabled: !(prefs?.wakeWordEnabled ?? true) })}
              className={toggleClass}
              style={{
                color: prefs?.wakeWordEnabled ? "var(--success)" : "var(--muted-foreground)",
              }}
            >
              {prefs?.wakeWordEnabled ? "● ON" : "○ OFF"}
            </button>
          </div>
          {errorMsg && (
            <p className="font-mono text-[10px]" style={{ color: "var(--destructive)" }}>
              ✕ {errorMsg}
            </p>
          )}
        </div>
      </HudPanel>

      <AgentToolsSummary index={2} agentSlug={AGENT_SLUGS.JARVIS} agentName="J.A.R.V.I.S." />
    </div>
  );
}

function NotificationsSection() {
  return (
    <div className="space-y-6">
      <HudPanel index={1} title="POWIADOMIENIA NA URZĄDZENIA" className="p-5">
        <p className="mt-2 min-w-0 break-words text-xs text-muted-foreground">
          Meldunki zawsze trafiają na dzwonek w aplikacji. Tu włączasz je też na telefonie, gdy
          aplikacja jest zamknięta — osobno w każdej przeglądarce (iPhone: po dodaniu do ekranu
          początkowego).
        </p>
        <div className="mt-4 space-y-4">
          <PushToggle />
          <PushTestButton />
        </div>
      </HudPanel>
      <HudPanel index={2} title="PORANNY BRIEFING" tone="quiet" className="p-5">
        <div className="mt-3">
          <BriefScheduleControls />
          <BriefDelivery />
        </div>
      </HudPanel>
      <WidgetKeyPanel index={3} />
    </div>
  );
}

const SOUND_TOGGLES: {
  key: "hum" | "ui" | "cinematic" | "agents" | "alerts" | "hover";
  label: string;
  hint: string;
}[] = [
  { key: "hum", label: "Szum reaktora", hint: "Tło sesji: głośniejsze, gdy agenci pracują." },
  {
    key: "ui",
    label: "Dźwięki interfejsu",
    hint: "Przyciski i sygnały. Wyłącza wszystkie efekty.",
  },
  { key: "cinematic", label: "Kinowe efekty", hint: "Zapłon, przejścia między modułami i menu." },
  { key: "agents", label: "Motywy agentów", hint: "Start, koniec i błąd zadania każdego agenta." },
  { key: "alerts", label: "Alerty", hint: "Powiadomienia, poranny brief, ostrzeżenia." },
  { key: "hover", label: "Dźwięk najechania", hint: "Ciche tyknięcie pod kursorem (komputer)." },
];

function LookSection() {
  const { settings, set } = useAudioSettings();
  return (
    <div className="space-y-6">
      <UiModeSettings index={1} />
      <HudPanel index={2} title="DŹWIĘK" tone="quiet" className="p-5">
        <div className="mt-4 space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <span className="font-display text-[10px] uppercase tracking-widest text-muted-foreground">
                Głośność
              </span>
              <span className="font-mono text-xs text-foreground">
                {Math.round(settings.master * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.master * 100)}
              onChange={(e) => set({ master: Number(e.target.value) / 100 })}
              className="mt-2 w-full accent-[color:var(--primary)]"
            />
          </div>
          {SOUND_TOGGLES.map((t) => {
            const on = settings[t.key];
            const muted = t.key !== "ui" && t.key !== "hum" && !settings.ui;
            return (
              <div
                key={t.key}
                className="flex items-center justify-between gap-4 border-t border-primary/20 pt-3"
              >
                <div className="min-w-0">
                  <p className="text-sm text-foreground">{t.label}</p>
                  <p className="text-xs text-muted-foreground">{t.hint}</p>
                </div>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={t.label}
                  disabled={muted}
                  onClick={() => set({ [t.key]: !on })}
                  className={cn(toggleClass, muted && "opacity-40")}
                  style={{ color: on ? "var(--success)" : "var(--muted-foreground)" }}
                >
                  {on ? "● ON" : "○ OFF"}
                </button>
              </div>
            );
          })}
        </div>
      </HudPanel>
    </div>
  );
}
