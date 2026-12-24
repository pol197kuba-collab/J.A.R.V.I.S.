// Klucz widgetów na telefonie: utworzenie, stan i usunięcie. Pełny klucz
// wychodzi z serwera tylko raz, w odpowiedzi na utworzenie.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hashWidgetKey, newWidgetKey } from "./feed.server";

export type WidgetKeyStatus = {
  /** Kiedy utworzono klucz (ISO); null = brak klucza. */
  createdAt: string | null;
  /** Kiedy joby ostatnio zapisały dane (ISO); null = jeszcze nie. */
  commuteAt: string | null;
  fundAt: string | null;
};

export const getWidgetKeyStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<WidgetKeyStatus> => {
    const { supabase, userId } = context;
    const [key, feeds] = await Promise.all([
      supabase.from("widget_keys").select("created_at").eq("owner_id", userId).maybeSingle(),
      supabase.from("widget_feeds").select("name, updated_at").eq("owner_id", userId),
    ]);
    const error = key.error ?? feeds.error;
    if (error) throw new Error(`Nie udało się wczytać stanu widgetów: ${error.message}`);
    const at = (name: string) => feeds.data?.find((f) => f.name === name)?.updated_at ?? null;
    return {
      createdAt: key.data?.created_at ?? null,
      commuteAt: at("commute"),
      fundAt: at("fund"),
    };
  });

/** Nowy klucz; poprzedni od razu przestaje działać. */
export const createWidgetKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ key: string; createdAt: string }> => {
    const key = newWidgetKey();
    const createdAt = new Date().toISOString();
    const { error } = await context.supabase
      .from("widget_keys")
      .upsert(
        { owner_id: context.userId, key_hash: await hashWidgetKey(key), created_at: createdAt },
        { onConflict: "owner_id" },
      );
    if (error) throw new Error(`Nie udało się utworzyć klucza: ${error.message}`);
    return { key, createdAt };
  });

export const deleteWidgetKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true }> => {
    const { error } = await context.supabase
      .from("widget_keys")
      .delete()
      .eq("owner_id", context.userId);
    if (error) throw new Error(`Nie udało się usunąć klucza: ${error.message}`);
    return { ok: true };
  });
