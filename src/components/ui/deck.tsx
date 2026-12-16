import { createElement, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

const LAYOUT = {
  stack: undefined,
  split: "deck--two",
  figures: "deck--kpi",
  "figures-five": "deck--kpi deck--kpi-5",
  statements: "deck--statements",
} as const;

/**
 * Blocks laid out together on a page, with the page's gap between them and
 * a runway under the last.
 *
 * - `stack` (default): one under the other.
 * - `split`: a wide column and a narrower one beside it; one column on a phone.
 * - `figures`: four MetricCards in a row; two, then one, as the page narrows.
 * - `figures-five`: the same with five across on a wide screen.
 * - `statements`: four StatementBlocks, the first wider: four across from
 *   1181px, two across below, and on a phone the first and last full width.
 *
 * In a client component, a section a server page made and passed in as a
 * prop goes in as `<>{section}</>`, not straight among the deck's children:
 * it can arrive after the deck is drawn and React then reads it as a list
 * item with no key (the settings page does this).
 */
type DeckOwn = {
  layout?: keyof typeof LAYOUT;
  /** Layout only: margins, alignment, a page's own arrangement. */
  className?: string;
  children: ReactNode;
};

export function Deck(
  props:
    | (DeckOwn & {
        /** A plain block (default), a section when the deck is one, or the form whose fields it lays out. */
        as?: "div" | "section";
      } & Omit<ComponentPropsWithoutRef<"div">, "className" | "children">)
    | (DeckOwn & { as: "form" } & Omit<ComponentPropsWithoutRef<"form">, "className" | "children">)
) {
  const { as = "div", layout = "stack", className, children, ...rest } = props;
  return createElement(as, { ...rest, className: cx("deck", LAYOUT[layout], className) }, children);
}
