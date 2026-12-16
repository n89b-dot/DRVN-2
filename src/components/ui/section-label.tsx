import { createElement, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * The short line that names what follows it: a section, a value, a group of
 * fields. Every page draws its labels with this, so the label voice changes
 * in one place.
 *
 * `variant` says what the label is for, not how it looks:
 * - `label`     — names a value or a field group. The default.
 * - `heading`   — names the section it leads. Inside `TileHead` or a `.bsec`
 *   row it sets at section-heading size.
 * - `attention` — something waiting on the member ("3 waiting on you").
 *
 * `as` picks the element, so a fieldset's `legend`, a form `label` or a
 * `figcaption` keep their meaning. It renders a `span` by default.
 */
export type SectionLabelVariant = "label" | "heading" | "attention";

const VARIANT_CLASS: Record<SectionLabelVariant, string> = {
  label: "microlabel",
  heading: "microlabel microlabel--ink",
  attention: "microlabel microlabel--live",
};

type SectionLabelElement = "span" | "p" | "div" | "legend" | "label" | "figcaption" | "dt" | "h1" | "h2" | "h3";

export function SectionLabel<E extends SectionLabelElement = "span">({
  as,
  variant = "label",
  className,
  children,
  ...rest
}: {
  as?: E;
  variant?: SectionLabelVariant;
  /** Layout only: margins, flex behaviour, visibility. */
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<E>, "className" | "children">) {
  return createElement(
    as ?? "span",
    { ...rest, className: cx(VARIANT_CLASS[variant], className) },
    children,
  );
}

/**
 * A word or count inside running text that is waiting on the member — "2
 * received open" in a page's summary line. It keeps the sentence's own type
 * and only marks the words; use `SectionLabel variant="attention"` for a
 * label on a line of its own.
 */
export function AttentionText({
  className,
  children,
  ...rest
}: { className?: string; children: ReactNode } & Omit<
  ComponentPropsWithoutRef<"span">,
  "className" | "children"
>) {
  return (
    <span className={cx("microlabel--live", className)} {...rest}>
      {children}
    </span>
  );
}
