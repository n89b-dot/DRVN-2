import type { ReactNode } from "react";

import { cx } from "@/lib/format";

export type Fact = { label: string; value: ReactNode };

/**
 * A few facts about one thing, each a small grey-labelled tile: Category,
 * Ships from, Brand, Part number. Two across on a phone, three from 768px.
 * A fact with no value is left out rather than shown empty; with no facts
 * it draws nothing.
 *
 * `figures`: sums of money that stand side by side (Payouts' Clearing,
 * Available, On hold, Paid out): two across at every width, no tiles, each
 * value a larger figure in lining digits.
 */
export function FactGrid({
  facts,
  label,
  figures = false,
  className,
}: {
  facts: Fact[];
  /** Names the list for a screen reader ("About this part"). */
  label: string;
  /** Sums side by side: two across, no tiles, larger figures. */
  figures?: boolean;
  /** Layout only. */
  className?: string;
}) {
  const shown = facts.filter((fact) => fact.value !== null && fact.value !== undefined && fact.value !== "");
  if (shown.length === 0) return null;
  return (
    <dl className={cx("factgrid", figures && "factgrid--figures", className)} aria-label={label}>
      {shown.map((fact) => (
        <div key={fact.label} className="factgrid__item">
          <dt className="factgrid__label">{fact.label}</dt>
          <dd className="factgrid__value">{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}
