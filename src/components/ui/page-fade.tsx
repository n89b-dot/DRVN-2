"use client";

import * as React from "react";
import type { ReactNode } from "react";

/**
 * PageFade — DESIGN.md, "Movement": you change page, a short fade.
 *
 * The root `template.tsx` and each page group's `template.tsx` wrap their
 * page in this. A template mounts again when the segment below it changes,
 * so on a change of page the one that leaves is drawn as a picture that
 * fades out, first and fast, over the page that has arrived. Within a group
 * the bar, the rail and the menu stay still; between groups (Garage to
 * Marketplace) the old screen fades over the new one. Nothing moves on a
 * refresh, a filter or a search, since those keep the same page.
 *
 * Only the leaving page is captured (`exit`, never `enter`): a captured
 * element can't be tapped, so the arriving page stays the live page from
 * its first frame and a tap during the fade lands on it (its bar or rail:
 * React shows the new page's own content when the fade ends, at most
 * 140ms later). e2e/page-fade.spec.ts holds this.
 *
 * The browser's view transitions draw it (React's `<ViewTransition>`); the
 * time lives in `10-unlayered-motion.css` (`.tuner-page`). Where a browser
 * has no view transitions, or React has no `ViewTransition`, the page simply
 * changes. With "reduce motion" on, the stylesheet makes it a cut.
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
    <ViewTransition exit="tuner-page" enter="none" default="none">
      {children}
    </ViewTransition>
  );
}
