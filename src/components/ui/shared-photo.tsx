"use client";

import * as React from "react";
import type { ReactNode } from "react";

type ViewTransitionProps = { name?: string; share?: string; default?: string; children?: ReactNode };

/**
 * SharedPhoto — DESIGN.md, "Movement": you open a part, its photo grows into
 * the part page's photo, and goes back the same way.
 *
 * Wrap the photo on both sides in a SharedPhoto with the same `name` (the
 * card on Home or the Marketplace, the photo at the top of the part page).
 * When the page changes and one leaves as the other arrives, the browser's
 * view transitions draw one photo moving from one place to the other
 * (React's `<ViewTransition>`, `.part-photo` in 10-unlayered-motion.css).
 * It moves on nothing else (`default="none"`). Where a browser or React has
 * no view transitions the page simply changes; with "reduce motion" on it is
 * a cut.
 *
 * A name must be on the page once: give it only where a part is shown once
 * (the Home wall, the Marketplace's results), never in a rail that can repeat it.
 */
export function SharedPhoto({ name, children }: { name: string; children: ReactNode }) {
  // Read when drawn, not when loaded: React's canary build has it, the
  // stable one does not.
  const ViewTransition = (React as { ViewTransition?: React.ComponentType<ViewTransitionProps> }).ViewTransition;
  if (!ViewTransition) return <>{children}</>;
  return (
    <ViewTransition name={name} share="part-photo" default="none">
      {children}
    </ViewTransition>
  );
}

/** The one name a part's photo travels under, on the card and its page. */
export function partPhotoName(partId: string): string {
  return `part-photo-${partId}`;
}
