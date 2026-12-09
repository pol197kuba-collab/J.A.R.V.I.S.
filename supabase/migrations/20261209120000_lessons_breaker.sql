-- Bezpiecznik wniosków (src/lib/markets/breaker.ts): gdy „AI z wnioskami”
-- przegrywa z AI w ostatnich 10 dniach, typer gra bez wniosków (werdykt =
-- werdykt AI). Stan zapisany przy każdej prognozie ai_learned, żeby diagnoza
-- odróżniała „wnioski grały” od „bezpiecznik wyłączył wnioski”.
-- NULL = wnioski działały (albo wiersz sprzed bezpiecznika).
ALTER TABLE public.market_predictions
  ADD COLUMN IF NOT EXISTS lessons_off JSONB;

COMMENT ON COLUMN public.market_predictions.lessons_off IS
  'Bezpiecznik wniosków: {pairs, learnedPct, aiPct, days, reasonPl} gdy ai_learned grało bez wniosków; NULL = wnioski grały.';
