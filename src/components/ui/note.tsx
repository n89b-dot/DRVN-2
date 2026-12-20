import { createElement, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * A short note set under what it explains, over a soft rule: how a fee is
 * worked out, what happens next, the small print of a section. Words in
 * `<b>` stand out in ink.
 *
 * Inside a block, `plain` drops the rule: the block's edge already sets the
 * note apart, and a rule there stops short of it and reads as a cut. Where
 * the rule is drawn, it runs the full width of what it sits in.
 *
 * Not a field's hint (that belongs to a control — FieldHint) and not a
 * warning (Alert).
 */
export function Note({
  as = "p",
  plain = false,
  className,
  children,
  ...rest
}: {
  /** A paragraph (default), or a span inside a line. */
  as?: "p" | "span" | "div";
  /** No rule above it: inside a Block, a Panel or a sheet. */
  plain?: boolean;
  /** Layout only: margins, grid placement. */
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"p">, "className" | "children">) {
  return createElement(as, { ...rest, className: cx("spec-note", plain && "spec-note--plain", className) }, children);
}
