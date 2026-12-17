"use client";

import { useEffect } from "react";

import { validTimeZone, VIEWER_TZ_COOKIE } from "@/lib/viewer-timezone";

/**
 * Tells the server the reader's zone, once, from the member frame: dates and
 * deadlines on the next page are then in their own zone (an offer that ends
 * at 10:43 PM UTC ends at 5:43 PM in New York). Written only when it differs
 * from what the server already knows. Draws nothing.
 */
export function ReaderTimeZone({ known }: { known: string | null }) {
  useEffect(() => {
    const zone = validTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (zone && zone !== known) document.cookie = `${VIEWER_TZ_COOKIE}=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`;
  }, [known]);
  return null;
}
