"use client";

import { useEffect, useRef } from "react";

/**
 * Review finding 2, without a second round trip: the first answer of
 * /messages draws the newest conversation as the peek, and this names it in
 * the address (`?peek=<id>`) once the page is up. Next takes a replaced
 * address into its router, so a live refresh or the 20-second poll asks for
 * the pinned conversation and a newer message elsewhere never swaps the pane
 * someone is typing in.
 *
 * Only where the peek is drawn: on a phone or a narrow window the pane is
 * not shown, so nothing is pinned (and nothing needs to be). If the window
 * widens later, the pin is made then.
 */
export function PinPeek({ id }: { id: string }) {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const pin = () => {
      // The pane is not drawn: there's nothing on screen to keep in place.
      if (!marker.current || marker.current.getClientRects().length === 0) return false;
      const url = new URL(window.location.href);
      if (url.searchParams.get("peek") === id) return true;
      url.searchParams.set("peek", id);
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
      return true;
    };
    if (pin()) return;
    const onResize = () => {
      if (pin()) window.removeEventListener("resize", onResize);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [id]);
  // Out of the pane's flow (no gap, no room); only there to say whether
  // the pane is drawn.
  return <span ref={marker} aria-hidden="true" className="pointer-events-none absolute h-0 w-0 overflow-hidden" />;
}
