// Zapis danych widgetów i skrót ich klucza. Odczyt robi funkcja widget_feed w
// bazie (migracja 20261224090000_widget_feeds.sql) — skrót musi być ten sam.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import type { CommuteWidgetLeg, FundWidgetLine } from "./feed";

type WidgetFeedData = { commute: { legs: CommuteWidgetLeg[] }; fund: FundWidgetLine };

export async function saveWidgetFeed<N extends keyof WidgetFeedData>(
  db: SupabaseClient<Database>,
  ownerId: string,
  name: N,
  data: WidgetFeedData[N],
): Promise<void> {
  const { error } = await db.from("widget_feeds").upsert(
    {
      owner_id: ownerId,
      name,
      data: data as unknown as Json,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "owner_id,name" },
  );
  if (error) throw new Error(`dane widgetu „${name}”: ${error.message}`);
}

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export function newWidgetKey(): string {
  return `jwk_${hex(crypto.getRandomValues(new Uint8Array(32)))}`;
}

export async function hashWidgetKey(key: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))));
}
