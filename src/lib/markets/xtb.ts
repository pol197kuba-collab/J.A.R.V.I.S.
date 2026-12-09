// MARKET GRID — instrumenty, którymi da się zagrać w XTB (konto w Polsce).
//
// PO CO: ruchy Doradcy i graczy funduszu mają się dać przenieść 1:1 na jedno
// konto, bez skakania po kilku giełdach. Od chwili włączenia (ustawienia
// funduszu → „Tylko XTB”, domyślnie włączone) typer wybiera instrumenty do
// prognoz TYLKO z tej listy. Działa od dziś w przód: prognozy i transakcje
// sprzed zmiany zostają w historii bez zmian.
//
// FORMA ma znaczenie przy przenoszeniu ruchu:
// - „akcje” / „etf” — prawdziwe papiery: tylko kupno, bez dźwigni;
// - „cfd” — kontrakt różnic kursowych: kupno i krótka sprzedaż, z dźwignią.
// Fundusz gra z dźwignią i na spadki, więc taki ruch w XTB to w praktyce CFD.
//
// LISTA jest ostrożna i NIE jest potwierdzona przez XTB — oferta zależy od
// regionu i się zmienia. Pewne są akcje GPW/USA, indeksy, surowce i waluty
// jako CFD oraz główne kryptowaluty jako CFD. ETF-y notowane w USA (SPY,
// QQQ…) nie są dostępne dla klientów detalicznych z UE jako papiery (brak
// dokumentu KID), a CFD na nie są tylko na część z nich — dlatego domyślnie
// ich tu nie ma. Symbole widoczne w xStation dopisuje się w ustawieniach
// funduszu (xtbExtra), a te, których tam nie ma, wyklucza (xtbExclude).
// Czysta logika, bez I/O.

export type XtbForm = "akcje" | "etf" | "cfd";

export type XtbInstrument = {
  /** Symbol w xStation (do wyszukania i przepisania zlecenia). */
  ticker: string;
  /** W jakiej formie jest dostępny; pierwsza = zalecana dla kupna. */
  forms: XtbForm[];
};

export const XTB_INSTRUMENTS: Readonly<Record<string, XtbInstrument>> = {
  // akcje GPW i USA — papiery i CFD
  "CDR.PL": { ticker: "CDR.PL", forms: ["akcje", "cfd"] },
  "PKN.PL": { ticker: "PKN.PL", forms: ["akcje", "cfd"] },
  "PKO.PL": { ticker: "PKO.PL", forms: ["akcje", "cfd"] },
  "AAPL.US": { ticker: "AAPL.US", forms: ["akcje", "cfd"] },
  "NVDA.US": { ticker: "NVDA.US", forms: ["akcje", "cfd"] },
  "MSFT.US": { ticker: "MSFT.US", forms: ["akcje", "cfd"] },
  // ETF z GPW (papier)
  "ETFBW20.PL": { ticker: "ETFBW20TR.PL", forms: ["etf"] },
  // indeksy — CFD
  WIG20: { ticker: "W20", forms: ["cfd"] },
  SPX: { ticker: "US500", forms: ["cfd"] },
  NDX: { ticker: "US100", forms: ["cfd"] },
  // surowce — CFD
  XAUUSD: { ticker: "GOLD", forms: ["cfd"] },
  XAGUSD: { ticker: "SILVER", forms: ["cfd"] },
  BRENT: { ticker: "OIL", forms: ["cfd"] },
  NGAS: { ticker: "NATGAS", forms: ["cfd"] },
  // waluty — CFD
  USDPLN: { ticker: "USDPLN", forms: ["cfd"] },
  EURPLN: { ticker: "EURPLN", forms: ["cfd"] },
  // kryptowaluty — tylko CFD (najpłynniejsze, oferowane od lat)
  BTC: { ticker: "BITCOIN", forms: ["cfd"] },
  ETH: { ticker: "ETHEREUM", forms: ["cfd"] },
  XRP: { ticker: "RIPPLE", forms: ["cfd"] },
  LTC: { ticker: "LITECOIN", forms: ["cfd"] },
  BCH: { ticker: "BITCOINCASH", forms: ["cfd"] },
  DOGE: { ticker: "DOGECOIN", forms: ["cfd"] },
  ADA: { ticker: "CARDANO", forms: ["cfd"] },
  DOT: { ticker: "POLKADOT", forms: ["cfd"] },
  LINK: { ticker: "CHAINLINK", forms: ["cfd"] },
  SOL: { ticker: "SOLANA", forms: ["cfd"] },
  XLM: { ticker: "STELLAR", forms: ["cfd"] },
  ETC: { ticker: "ETHEREUMCLASSIC", forms: ["cfd"] },
};

export type XtbUniverse = {
  /** Dodane ręcznie (widoczne w xStation, a nie ma ich na liście). */
  extra?: readonly string[];
  /** Wykluczone ręcznie. */
  exclude?: readonly string[];
};

/** Czy instrumentem da się zagrać w XTB (lista + ustawienia). */
export function isXtbTradable(symbol: string, u: XtbUniverse = {}): boolean {
  if (u.exclude?.includes(symbol)) return false;
  return Object.hasOwn(XTB_INSTRUMENTS, symbol) || (u.extra?.includes(symbol) ?? false);
}

/** Jak przepisać ruch do XTB: symbol w xStation i forma dla danego kierunku. */
export function xtbOrderHint(
  symbol: string,
  direction: "up" | "down",
  leveraged: boolean,
  u: XtbUniverse = {},
): { ticker: string; form: XtbForm } | null {
  if (!isXtbTradable(symbol, u)) return null;
  const known = XTB_INSTRUMENTS[symbol];
  // dopisany ręcznie: zakładamy CFD (jedyna forma, która zawsze pozwala na oba kierunki)
  const forms = known?.forms ?? (["cfd"] as XtbForm[]);
  const ticker = known?.ticker ?? symbol;
  if (direction === "down" || leveraged) {
    return forms.includes("cfd") ? { ticker, form: "cfd" } : null;
  }
  return { ticker, form: forms[0] };
}

/** Lista symboli z pola tekstowego („BNB, sol ,AVAX”) → ["BNB","SOL","AVAX"]. */
export function parseSymbolList(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw.filter((x): x is string => typeof x === "string")
    : typeof raw === "string"
      ? raw.split(/[\s,;]+/)
      : [];
  return [
    ...new Set(
      list.map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z0-9._-]{1,20}$/.test(s)),
    ),
  ];
}
