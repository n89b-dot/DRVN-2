import Link from "next/link";
import type { ComponentPropsWithoutRef, MouseEvent, ReactNode } from "react";

import { cx } from "@/lib/format";
import { ChosenPiece } from "./chosen-piece";
import { Icon } from "./icons";
import { SectionLabel } from "./section-label";

/**
 * The selection/filtering family — the `.filters` + `.fbtn` recipes as
 * semantic components, so no page decides for itself whether a filter row
 * wraps, scrolls, or stacks.
 *
 * An axis of related refinements is one labelled group; single-select uses
 * `aria-current` (link mode) or `aria-pressed` (button mode); every target
 * keeps the 40px floor at every width. Tuner's look: each chip is a grey
 * pill and the chosen one is black, and when one chip in the group is chosen
 * the black piece slides to it (`ChosenPiece`).
 *
 * Axis grammar (already in the CSS, now named):
 * - default        — a plain wrapping row (tab-like registers).
 * - `stack`        — the primary axis, on its own line.
 * - `sub`          — a quieter secondary axis beneath a primary one.
 * - `scroll`       — compact widths scroll sideways in the page gutter
 *                    instead of wrapping; pair with `sub` for dense axes.
 * - `fit`          — a short, fixed set of segments that
 *                    must all be visible on a phone: below 640px they share
 *                    the row in equal columns, icon over word, and the
 *                    leading label steps aside. Never a sideways scroll.
 * - `sticky`       — stays under the top bar while the page scrolls, on a
 *                    phone and a wide screen, on its own background to the
 *                    page gutter and with no line under it. `lead` is room
 *                    at its start for one control of the page's own (Home's
 *                    "whose parts" button, which Home shows and hides).
 *
 * A scrolling row also drops its leading label below 640px — on a phone the
 * label cost ~100px and pushed real choices off-screen.
 */
export function FilterGroup({
  label,
  ariaLabel,
  stack = false,
  sub = false,
  scroll = false,
  fit = false,
  segmented = false,
  hug = false,
  sticky = false,
  deal = false,
  dealFrom,
  lead,
  question,
  as = "div",
  className,
  children,
}: {
  /** `nav` when the chips move between sections rather than filter a list. */
  as?: "div" | "nav";
  /** Visible mono introduction for the axis ("Read state", "Sort"). */
  label?: ReactNode;
  /** A question that opens the row in the page's own words, at body size
   *  ("Shopping for a vehicle?"): for a row that asks, where `label` names. */
  question?: ReactNode;
  /** Accessible name for the group; falls back to `label` when it's a string. */
  ariaLabel?: string;
  stack?: boolean;
  sub?: boolean;
  scroll?: boolean;
  fit?: boolean;
  /** Two or three links that split one list (Received · Made): one grey
   *  pill the width of its column, the black piece under the chosen half. */
  segmented?: boolean;
  /** With `segmented`: the pill hugs its words, on the left, instead of
   *  filling its column (Saved · Following). */
  hug?: boolean;
  /** Stays under the top bar while the page scrolls. */
  sticky?: boolean;
  /** A control of the page's own at the row's start, kept in view when the row scrolls sideways. */
  lead?: ReactNode;
  /** As the row appears, its pills are dealt out one after another
   *  (DESIGN.md, Movement: Unfold). Give the group a `key` that changes
   *  with what it lists to deal them again. */
  deal?: boolean;
  /** With `deal`: where the control that opened the row is, as an x in the
   *  viewport (its centre), read once as the row appears. Each pill is
   *  dealt from that side. Without it they are dealt from just above. */
  dealFrom?: () => number | null;
  className?: string;
  children: ReactNode;
}) {
  const Tag = as;
  return (
    <Tag
      className={cx(
        "filters",
        stack && "filters--stack",
        sub && "filters--sub",
        scroll && "filters--scroll",
        fit && "filters--fit",
        segmented && "filters--seg",
        segmented && hug && "filters--hug",
        sticky && "filters--sticky",
        deal && "filters--deal",
        className
      )}
      role={as === "nav" ? undefined : "group"}
      aria-label={ariaLabel ?? (typeof label === "string" ? label : typeof question === "string" ? question : undefined)}
    >
      <ChosenPiece dealFrom={deal ? dealFrom : undefined} />
      {lead != null && lead !== false && <span className="filters__lead">{lead}</span>}
      {label && <FilterLabel>{label}</FilterLabel>}
      {question && <span className="filters__question">{question}</span>}
      {children}
    </Tag>
  );
}

/**
 * The name at the start of a row of filters. FilterGroup draws its own
 * from `label`; this is for a row that is not a FilterGroup (the applied
 * filters, the category list, the filter sheet).
 */
export function FilterLabel({ children }: { children: ReactNode }) {
  return <SectionLabel className="filters__label">{children}</SectionLabel>;
}

/**
 * The count on a filter chip or tab, when it is not a plain number the chip
 * draws from `count` (an unknown count, a number with its own label). `live`
 * once painted it red; a count is never red now (DESIGN.md, "Colour"), so it
 * looks like any other count and the option only keeps the meaning.
 */
export function FilterCount({
  live = false,
  className,
  children,
  ...rest
}: { live?: boolean; className?: string; children: ReactNode } & Omit<ComponentPropsWithoutRef<"span">, "className" | "children">) {
  return (
    <span {...rest} className={cx("n", live && "n--live", className)}>
      {children}
    </span>
  );
}

/** Optional count suffix on a filter target. */
function Count({ count, live }: { count?: number | null; live?: boolean }) {
  if (count == null || count <= 0) return null;
  return <FilterCount live={live}>{count}</FilterCount>;
}

/** A plain press is answered in place; one that opens a new tab follows the link. */
const inPlace = (act?: () => void) =>
  act &&
  ((event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    event.preventDefault();
    act();
  });

/** An unavailable choice is a link that opens nothing, in a new tab either. */
const opensNothing = (event: MouseEvent) => event.preventDefault();

/**
 * Link-mode filter chip — for server-rendered, URL-backed refinement (the
 * DRVN default: every filter state is a shareable address).
 *
 * `unavailable`: a choice known to have nothing behind it. It is dimmed, says
 * it is unavailable and does nothing when pressed, but it can still be
 * reached: a row of them scrolls by keyboard, and one that dims under the
 * member's focus keeps it (it stays the same link).
 */
export function FilterLink({
  selected = false,
  unavailable = false,
  count,
  live,
  className,
  children,
  ...rest
}: {
  selected?: boolean;
  /** Known to have nothing behind it: dimmed, reachable, does nothing. */
  unavailable?: boolean;
  count?: number | null;
  live?: boolean;
  className?: string;
  children: ReactNode;
} & ComponentPropsWithoutRef<typeof Link>) {
  return (
    <Link
      className={cx("fbtn", selected && "is-on", className)}
      aria-current={selected ? "true" : undefined}
      {...rest}
      {...(unavailable && { "aria-disabled": true, onClick: opensNothing, onAuxClick: opensNothing })}
    >
      {children}
      <Count count={count} live={live} />
    </Link>
  );
}

/**
 * Button-mode filter chip — for client-state toggles. `aria-pressed` drives
 * the black of a chosen chip in the stylesheet, so state and styling cannot
 * drift apart.
 *
 * `selected` (instead of `pressed`) is for a chip that opens something, such
 * as a sheet of categories, and shows whether its filter is set: it is not a
 * toggle, so it carries no `aria-pressed`.
 *
 * `clear` (with `selected`): the chip names what is chosen and ends in a ×
 * that lets it go — one black pill holding two targets, the name (which
 * still opens its sheet) and the × (a link back without it).
 */
export function FilterButton({
  pressed = false,
  selected,
  count,
  live,
  clear,
  icon,
  className,
  children,
  type = "button",
  ...rest
}: {
  pressed?: boolean;
  /** Shows the filter is set, on a chip that is not a toggle. */
  selected?: boolean;
  count?: number | null;
  live?: boolean;
  /** Where the × goes, and what it says to a screen reader ("Show all
   *  parts"). `onClear` does it in place of following the link. */
  clear?: { href: string; label: string; onClear?: () => void };
  /** With `clear`: a mark before the name (a category's shape). */
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
} & ComponentPropsWithoutRef<"button">) {
  if (clear && selected) {
    return (
      <span className={cx("fbtn fbtn--clear is-on", className)}>
        <button type={type} className="fbtn__name" {...rest}>
          {icon}
          {/* One line; it ends in "…" only where it is wider than the screen. */}
          <span className="fbtn__words">{children}</span>
        </button>
        <Link href={clear.href} className="fbtn__x" aria-label={clear.label} onClick={inPlace(clear.onClear)}>
          <Icon name="close" className="h-4 w-4" />
        </Link>
      </span>
    );
  }
  return (
    <button
      type={type}
      className={cx("fbtn", selected && "is-on", className)}
      aria-pressed={selected === undefined ? pressed : undefined}
      {...rest}
    >
      {children}
      <Count count={count} live={live} />
    </button>
  );
}

/**
 * A filter in force that has no chip of its own in the row (a status reached
 * from a link elsewhere): drawn as a selected chip, not pressable.
 */
export function CurrentFilter({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span className={cx("fbtn is-on", className)} aria-current="true">
      {children}
    </span>
  );
}

/**
 * An applied filter as a removable chip (`.chip--x`) — clicking it clears
 * that dimension. Used by the Marketplace, for what its Filters sheet and
 * Part type set. It is drawn 32px tall, a step under the pills over it, and
 * takes a press over 40.
 */
export function ActiveFilterChip({
  href,
  children,
  label,
  onClear,
}: {
  href: string;
  children: ReactNode;
  /** Accessible action name, e.g. "Clear condition filter". */
  label: string;
  /** Clears it in place of following the link. */
  onClear?: () => void;
}) {
  return (
    <Link href={href} className="chip chip--x" aria-label={label} onClick={inPlace(onClear)}>
      <span className="chip__on">
        {children}
        <Icon name="close" className="h-4 w-4 shrink-0" />
      </span>
    </Link>
  );
}
