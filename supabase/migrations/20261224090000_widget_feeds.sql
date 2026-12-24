-- =========================================================================
-- WIDGETY NA TELEFONIE — dane poza publicznym logiem Actions.
--
-- Dotąd joby (Commute Watch, Market Grid) wypisywały dane widgetów w logu
-- przebiegu, a repozytorium jest publiczne: czasy dojazdu i wyniki funduszu
-- mógł przeczytać każdy. Teraz job zapisuje je tutaj, a zaplanowane zadanie
-- Claude odczytuje JEDNĄ funkcją, widget_feed(klucz, nazwa).
--
-- Klucz jest osobny (nie klucz do bazy): otwiera tylko te dwa zestawy danych,
-- tylko do odczytu. W bazie leży wyłącznie jego skrót SHA-256, a nowy klucz
-- z Ustawień → Powiadomienia unieważnia poprzedni.
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.widget_feeds (
  owner_id   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL CHECK (name IN ('commute', 'fund')),
  -- Kształt: src/lib/widgets/feed.ts.
  data       JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, name)
);

REVOKE ALL ON public.widget_feeds FROM anon, authenticated;
GRANT SELECT ON public.widget_feeds TO authenticated;
GRANT ALL ON public.widget_feeds TO service_role;

ALTER TABLE public.widget_feeds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Widget feeds: owner reads" ON public.widget_feeds;
CREATE POLICY "Widget feeds: owner reads"
  ON public.widget_feeds FOR SELECT TO authenticated
  USING (auth.uid() = owner_id);

CREATE TABLE IF NOT EXISTS public.widget_keys (
  owner_id   UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  -- SHA-256 klucza, hex. Samego klucza nie da się stąd odtworzyć.
  key_hash   TEXT NOT NULL UNIQUE CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE ALL ON public.widget_keys FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.widget_keys TO authenticated;
GRANT ALL ON public.widget_keys TO service_role;

ALTER TABLE public.widget_keys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Widget keys: owner manages" ON public.widget_keys;
CREATE POLICY "Widget keys: owner manages"
  ON public.widget_keys FOR ALL TO authenticated
  USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

-- SECURITY DEFINER, bo woła ją rola anon (zadanie nie loguje się na konto).
-- Zły klucz i brak danych dają to samo: NULL.
CREATE OR REPLACE FUNCTION public.widget_feed(p_key TEXT, p_name TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object('at', f.updated_at, 'data', f.data)
  FROM public.widget_keys k
  JOIN public.widget_feeds f ON f.owner_id = k.owner_id
  WHERE k.key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
    AND f.name = p_name
$$;

REVOKE ALL ON FUNCTION public.widget_feed(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.widget_feed(TEXT, TEXT) TO anon, authenticated, service_role;
