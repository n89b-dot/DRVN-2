import { createElement, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * A short note set under what it explains, over a soft rule: how a fee is
 * worked out, what happens next, the small print of a section. Words in
 * `<b>` stand out in ink.
 *
 * Not a field's hint (that belongs to a control — FieldHint) and not a
 * warning (Alert).
 */
export function Note({
  as = "p",
  className,
  children,
  ...rest
}: {
  /** A paragraph (default), or a span inside a line. */
  as?: "p" | "span" | "div";
  /** Layout only: margins, grid placement. */
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"p">, "className" | "children">) {
  return createElement(as, { ...rest, className: cx("spec-note", className) }, children);
}
