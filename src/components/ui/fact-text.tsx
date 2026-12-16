import { createElement, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * A fact at reading size: a price, a car's name, a count. Sans with figures
 * that line up (tabular numerals); the part in `<b>` is the value, in ink.
 * Mono stays for small labels — figures and names at 16px read better in
 * Sans. `size="giant"` is the one big figure a page leads with.
 */
export function FactText({
  as = "span",
  size = "reading",
  className,
  children,
  ...rest
}: {
  /** A span inside a line (default), a paragraph, or a description list. */
  as?: "span" | "p" | "div" | "dl";
  /** `giant`: one figure drawn as large as a MetricCard's (a part's asking
   *  price, a count on the front page). */
  size?: "reading" | "giant";
  /** Layout and weight only. */
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"span">, "className" | "children">) {
  return createElement(as, { ...rest, className: cx(size === "giant" ? "num-giant" : "kv", className), children });
}
