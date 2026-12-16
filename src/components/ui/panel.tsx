import { createElement, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * Panel — DESIGN.md, "Signature pieces": black, with fine vertical lines.
 * In dark it turns over and is the one white block on the page. At most
 * one to a page: what the page leads with or ends on.
 *
 * Whatever is put inside takes the panel's colours (a Statement's two tones,
 * a button, a label, a Ruler, a Readout), in both themes, so nothing placed
 * in a panel needs a rule of its own. With nothing in it, it draws nothing.
 */
type PanelElement = "section" | "aside" | "div";

export function Panel({
  as = "section",
  className,
  children,
  ...rest
}: {
  /** `section` (default) with a heading inside, or `aside` when it is beside the page's point. */
  as?: PanelElement;
  /** Layout only: margins, grid placement. */
  className?: string;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<"section">, "className" | "children">) {
  if (children == null || children === false) return null;
  return createElement(as, { className: cx("panel", className), ...rest }, children);
}
