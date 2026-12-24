import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { HudPanel } from "@/components/jarvis/HudPanel";
import { audio } from "@/lib/audio/AudioEngine";
import { widgetTaskText, type WidgetFeedName } from "@/lib/widgets/feed";
import {
  createWidgetKey,
  deleteWidgetKey,
  getWidgetKeyStatus,
  type WidgetKeyStatus,
} from "@/lib/widgets/keys.functions";

const WIDGETS: { name: WidgetFeedName; label: string }[] = [
  { name: "commute", label: "Dojazd" },
  { name: "fund", label: "Ranking botów" },
];

const btnClass =
  "font-display shrink-0 border border-primary/60 px-3 py-2 text-[10px] uppercase tracking-widest text-primary hover:bg-primary/20 disabled:opacity-40";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pl-PL") : "jeszcze nie");

/** Klucz, którym zaplanowane zadania Claude czytają dane widgetów na telefonie. */
export function WidgetKeyPanel({ index }: { index: number }) {
  const fetchStatus = useServerFn(getWidgetKeyStatus);
  const create = useServerFn(createWidgetKey);
  const remove = useServerFn(deleteWidgetKey);
  const [status, setStatus] = useState<WidgetKeyStatus | null>(null);
  // Pełny klucz żyje tylko tutaj, do wyjścia z ekranu — serwer go nie pamięta.
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [copied, setCopied] = useState<WidgetFeedName | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchStatus()
      .then(setStatus)
      .catch((err) => setError(err instanceof Error ? err.message : "Nie udało się wczytać."));
  }, [fetchStatus]);

  const run = async (action: () => Promise<void>) => {
    audio.playClick();
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się.");
    } finally {
      setBusy(false);
    }
  };

  const onCreate = () =>
    run(async () => {
      const { key, createdAt } = await create();
      setFreshKey(key);
      setCopied(null);
      setStatus((s) => ({ commuteAt: null, fundAt: null, ...s, createdAt }));
    });

  const onDelete = () =>
    run(async () => {
      await remove();
      setFreshKey(null);
      setStatus((s) => (s ? { ...s, createdAt: null } : s));
    });

  const onCopy = (name: WidgetFeedName) =>
    run(async () => {
      await navigator.clipboard.writeText(taskText(name, freshKey!));
      setCopied(name);
    });

  return (
    <HudPanel index={index} title="WIDGETY NA TELEFONIE" tone="quiet" className="p-5">
      <p className="mt-2 min-w-0 break-words text-xs text-muted-foreground">
        Widgety „Dojazd” i „Ranking botów” czytają dane osobnym kluczem. Otwiera on tylko te dwa
        zestawy, tylko do odczytu. Nowy klucz unieważnia poprzedni.
      </p>
      {status && (
        <dl className="mt-3 grid gap-1 text-xs text-muted-foreground">
          <div>Klucz: {status.createdAt ? `utworzony ${when(status.createdAt)}` : "brak"}</div>
          <div>Dane dojazdu: {when(status.commuteAt)}</div>
          <div>Dane rankingu: {when(status.fundAt)}</div>
        </dl>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={btnClass} disabled={busy || !status} onClick={onCreate}>
          {status?.createdAt ? "Wymień klucz" : "Utwórz klucz"}
        </button>
        {status?.createdAt && (
          <button type="button" className={btnClass} disabled={busy} onClick={onDelete}>
            Usuń klucz
          </button>
        )}
      </div>
      {freshKey && (
        <div className="mt-4 space-y-4">
          <p className="text-xs text-warning">
            Skopiuj teraz obie instrukcje, klucz widać tylko raz. Wklej je w claude.ai w
            zaplanowanych zadaniach „Widget: Dojazd” i „Widget: Ranking botów”, w miejsce tekstu po
            „THE TASK.”
          </p>
          {WIDGETS.map((w) => (
            <div key={w.name}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={`widget-task-${w.name}`} className="text-xs text-foreground">
                  Instrukcja: {w.label}
                </label>
                <button
                  type="button"
                  className={btnClass}
                  disabled={busy}
                  onClick={() => onCopy(w.name)}
                >
                  {copied === w.name ? "Skopiowano" : "Kopiuj"}
                </button>
              </div>
              <textarea
                id={`widget-task-${w.name}`}
                readOnly
                rows={5}
                value={taskText(w.name, freshKey)}
                className="font-mono no-scrollbar mt-2 w-full border border-primary/40 bg-black/40 px-3 py-2 text-xs text-foreground"
              />
            </div>
          ))}
        </div>
      )}
      {error && <p className="mt-3 text-xs text-destructive">{error}</p>}
    </HudPanel>
  );
}

function taskText(name: WidgetFeedName, key: string): string {
  return widgetTaskText(name, {
    url: import.meta.env.VITE_SUPABASE_URL,
    publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    key,
  });
}
