"use client";

import * as React from "react";
import type { ReactNode } from "react";

/**
 * PageFade — DESIGN.md, "Movement": you change page, a short cross-fade.
 *
 The root `template.tsx` and each page group's `template.tsx` wrap their
 * page in this. A template mounts again when the segment below it changes,
 * so the page that leaves fades out first and fast and the one that arrives
 * fades in after it. Within a group the bar, the rail and the menu stay
 * still; between groups (Garage to Marketplace) the whole screen cross-fades,
 * and the frame, drawn the same on both sides, looks still. Nothing moves on
 * a refresh, a filter or a search, since those keep the same page.
 *
 * The browser's view transitions draw it (React's `<ViewTransition>`); the
 * times live in `10-unlayered-motion.css` (`.tuner-page`). Where a browser
 * has no view transitions, or React has no `ViewTransition`, the page simply
 * changes. With "reduce motion" on, the stylesheet makes it a cut. Clicks
 * pass through while it plays, so the next tap is never held up.
 */
const ViewTransition = (React as { ViewTransition?: React.ComponentType<{
  enter?: string;
  exit?: string;
  default?: string;
  children?: ReactNode;
}> }).ViewTransition;

export function PageFade({ children }: { children: ReactNode }) {
  if (!ViewTransition) return <>{children}</>;
  return (
    <ViewTransition enter="tuner-page" exit="tuner-page" default="none">
      {children}
    </ViewTransition>
  );
}
