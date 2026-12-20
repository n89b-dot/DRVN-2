import type { ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * One line of money or terms: what it is on the left, the amount on the
 * right, in figures that line up. Lines rule off one another; `total` is the
 * last line, over a stronger rule and in larger figures.
 */
export function SummaryLine({
  label,
  value,
  total = false,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  /** The line the others add up to. */
  total?: boolean;
  /** Layout only: alignment. */
  className?: string;
}) {
  return (
    <div className={cx("sheet__row", total && "sheet__total", className)}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
