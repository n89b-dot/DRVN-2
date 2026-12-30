"use client";

import type { ReactNode } from "react";

import { cx } from "@/lib/format";

import { FilterButton } from "./filters";
import { Icon } from "./icons";
import { Popover, returnFocusTo, type PopoverMenu } from "./popover";

/**
 * One filter as one pill: its name with a chevron while nothing is chosen,
 * then black with what was chosen and a × that lets it go. Pressing it opens
 * its choices (Popover): a panel under it on a wide screen, the bottom sheet
 * on a phone. After a choice or the ×, focus is on the pill as then drawn.
 *
 * `clear` is what makes the black pill end in a ×. With `chosen` and no
 * `clear` the pill keeps its name and turns black (the phone's Part type and
 * Filters, whose choices are named by chips under the row).
 */
export function FilterPopover({
  name,
  value,
  chosen = Boolean(value),
  clear,
  icon,
  chevron = true,
  label = name,
  className,
  pillClassName,
  ...popover
}: {
  /** The filter: "Condition". The pill's words until something is chosen. */
  name: string;
  /** What was chosen, in words, or drawn (a car's year smaller than its model). */
  value?: ReactNode;
  /** `value` in plain words, where it is drawn. */
  valueLabel?: string;
  /** What `value` is, where the pill's name is an invitation ("Select your
   *  car"): "Car". */
  valueFor?: string;
  /** Something is chosen, on a pill that keeps its name. */
  chosen?: boolean;
  /** The ×: where it goes without script, its name, and what it does with it. */
  clear?: { href: string; label: string; onClear?: () => void };
  /** Before the words. */
  icon?: ReactNode;
  /** `false` for a pill whose icon already says it opens (Filters). */
  chevron?: boolean;
  /** The panel's name, where it is not the filter's. */
  label?: string;
  width?: "s" | "m" | "l" | "wide";
  across?: string;
  footer?: (menu: PopoverMenu) => ReactNode;
  /** Layout only. */
  className?: string;
  /** Layout only, on the pill itself. */
  pillClassName?: string;
  children: (menu: PopoverMenu) => ReactNode;
}) {
  const { valueLabel, valueFor = name, ...rest } = popover;
  const said = valueLabel ?? (typeof value === "string" ? value : undefined);
  const x = clear?.onClear && { ...clear, onClear: () => { returnFocusTo(label); clear.onClear?.(); } };
  return (
    <Popover
      {...rest}
      label={label}
      className={className}
      opener={(opener) =>
        value != null && clear ? (
          <FilterButton selected clear={x ?? clear} icon={icon} className={pillClassName} aria-label={`${valueFor}: ${said}. Change`} {...opener}>
            {value}
          </FilterButton>
        ) : (
          <FilterButton selected={chosen} className={cx("fbtn--opens", !chevron && "fbtn--plain", pillClassName)} {...opener}>
            {icon}
            {name}
            {chevron && <Icon name="chevron-down" className="fbtn__chev" />}
          </FilterButton>
        )
      }
    />
  );
}
