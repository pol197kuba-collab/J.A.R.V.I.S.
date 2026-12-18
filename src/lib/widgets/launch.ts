// Starts from the Android widget: the "Mów" button opens the app with
// `?listen=1`, which starts one voice command right away. Pure, tested.

/** Name of the query parameter the widget's "Mów" button adds. */
export const LISTEN_PARAM = "listen";

/**
 * Whether the URL asks to start listening, and the same URL without the
 * parameter (so a reload or the back button doesn't start the mic again).
 */
export function takeListenParam(href: string): { listen: boolean; cleaned: string } {
  const url = new URL(href);
  const value = url.searchParams.get(LISTEN_PARAM);
  if (value === null) return { listen: false, cleaned: href };
  url.searchParams.delete(LISTEN_PARAM);
  return { listen: value === "1" || value === "true", cleaned: url.toString() };
}
