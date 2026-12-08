-- =========================================================================
-- MARKET GRID — logi do diagnozy botów i historia diagnoz.
--
-- 1. market_predictions: pełniejszy zapis tego, na czym oparto prognozę.
--    features      — migawka wejścia: wskaźniki (RSI, momentum, SMA, zakres,
--                    zmienność), wkłady sygnałów, wydźwięk i nagłówki newsów,
--                    dokładna linia, którą dostał model, miejsce w rankingu
--                    instrumentów i dostępność w XTB. Bez niej nie da się
--                    po fakcie sprawdzić, CZEGO model nie zauważył.
--    lessons_meta  — wnioski w formie danych (klucz, rodzaj, reżim, klasa,
--                    kierunek, wydźwięk, liczby) obok zdań w `lessons`.
--    lesson_version — format wniosków (NULL = sprzed lessons_meta).
--    Starsze wiersze zostają jak są: diagnoza odtwarza ich wnioski ze zdań
--    (lessons.ts: parseLessonText) — historia niepełna, ale nie zgubiona.
--
-- 2. market_diagnoses: diagnoza botów (src/lib/markets/diagnosis.ts) liczona
--    po każdym przeliczeniu funduszu i na żądanie z /rynki. Jeden wiersz na
--    właściciela i dzień (kolejne przeliczenie tego dnia nadpisuje), starsze
--    dni zostają — da się porównać, jak zmieniała się diagnoza.
-- =========================================================================

ALTER TABLE public.market_predictions
  ADD COLUMN IF NOT EXISTS features       JSONB,
  ADD COLUMN IF NOT EXISTS lessons_meta   JSONB,
  ADD COLUMN IF NOT EXISTS lesson_version SMALLINT;

CREATE TABLE IF NOT EXISTS public.market_diagnoses (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Dzień, na który policzono diagnozę (koniec okresu, YYYY-MM-DD).
  as_of        DATE NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Wersja formatu raportu (diagnosis.ts: DIAGNOSIS_VERSION).
  version      SMALLINT NOT NULL,
  -- 'job' (nocny przebieg) | 'manual' (przycisk w /rynki) | 'script' (CLI).
  trigger      TEXT NOT NULL DEFAULT 'job' CHECK (trigger IN ('job', 'manual', 'script')),
  -- Pełny raport (JSON) i ta sama treść jako markdown — do czytania wprost
  -- z bazy, do skopiowania i dla Claude'a w kolejnych sesjach.
  report       JSONB NOT NULL,
  summary_md   TEXT NOT NULL,
  UNIQUE (owner_id, as_of)
);

CREATE INDEX IF NOT EXISTS idx_market_diagnoses_owner
  ON public.market_diagnoses (owner_id, as_of DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.market_diagnoses TO authenticated;
GRANT ALL ON public.market_diagnoses TO service_role;

ALTER TABLE public.market_diagnoses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Market diagnoses: owner manages" ON public.market_diagnoses;
CREATE POLICY "Market diagnoses: owner manages"
  ON public.market_diagnoses FOR ALL TO authenticated
  USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
