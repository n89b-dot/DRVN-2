import { createElement, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * Statement — DESIGN.md, "Type": the largest thing on a page, in two tones.
 * It is grey, with the words that carry it in black: wrap those words in
 * `<strong>`. With no words picked out, it is all black.
 *
 *   <Statement>Nothing listed for your <strong>2019 Alfa Romeo Giulia Quadrifoglio</strong> yet</Statement>
 *
 * A car's name is ordinary text in it and wraps. Sizes, phone first then
 * from 768px wide: `s` 32 · `m` 32 then 40 (the default) · `l` 40 then 48 ·
 * `xl` 48 then 64. `page` is a page's own name in a large head
 * (Marketplace): 40 on a phone, growing with the window to 64. `lead` is for a page that is its sentence (Home): 32 on
 * a phone and up to 1200px, then 64. `xs` is the small statement inside a
 * block (StatementBlock): 24, then 32 from 1181px. Inside a `Panel` it takes the panel's
 * two tones.
 * With nothing to say it draws nothing.
 */
export type StatementSize = "xs" | "s" | "m" | "l" | "xl" | "page" | "lead";
type StatementElement = "h1" | "h2" | "h3" | "p" | "div";

export function Statement({
  as = "h1",
  size = "m",
  className,
  children,
  ...rest
}: {
  /** The heading level it is on the page; `p` when it is not a heading;
   *  `div` around a heading and a control that follows its words (Home's
   *  sentence and its Clear), so the heading's name is only its words. */
  as?: StatementElement;
  size?: StatementSize;
  /** Layout only: margins, width. */
  className?: string;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<"h1">, "className" | "children">) {
  if (children == null || children === false || children === "") return null;
  return createElement(as, { className: cx("statement", `statement--${size}`, className), ...rest }, children);
}
