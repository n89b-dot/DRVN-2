"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { validTimeZone, VIEWER_TZ_COOKIE } from "@/lib/viewer-timezone";

/** The zone this browser last told the server, from its own cookie. */
function cookieZone(): string | null {
  const pair = document.cookie.split("; ").find((part) => part.startsWith(`${VIEWER_TZ_COOKIE}=`));
  return validTimeZone(pair ? decodeURIComponent(pair.slice(VIEWER_TZ_COOKIE.length + 1)) : null);
}

/**
 * Tells the server the reader's zone: dates and deadlines are then in their
 * own zone (an offer that ends at 10:43 PM UTC ends at 5:43 PM in New York).
 * Written only when it differs from what the server already knows. Draws
 * nothing.
 *
 * On every page, from the front door and sign-in on, so a member's first
 * page is usually already in their zone. Where a page was drawn before the
 * server knew (`refresh`, the member frame: a first visit straight to a
 * member's page), it is drawn again once the zone is written, so its times
 * are right from the first look, not from the next page (walk-through 10).
 */
export function ReaderTimeZone({ known, refresh = false }: { known?: string | null; refresh?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    const zone = validTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    const told = known === undefined ? cookieZone() : known;
    if (!zone || zone === told) return;
    document.cookie = `${VIEWER_TZ_COOKIE}=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`;
    if (refresh) router.refresh();
  }, [known, refresh, router]);
  return null;
}
