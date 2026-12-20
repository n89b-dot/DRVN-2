"use client";

import { useRef } from "react";

import { cx } from "@/lib/format";

import { usePopover } from "./use-popover";

/**
 * One refinement behind one chip — the finder's per-filter popover.
 *
 * The chip (`.fbtn`) names the dimension while it's idle and wears the
 * applied value inked (`is-on`) once one is set: "Vehicle ⌄" becomes
 * "BMW M4 ⌄". Opening it drops a small anchored panel with just that
 * dimension's fields and an Apply submit — never a modal, so the results
 * stay visible while refining (the Etsy/Care.com filter-row idiom).
 *
 * The panel's children stay mounted while closed (`hidden`, not unmounted),
 * so inside a GET form every field still submits with the search — the URL
 * stays the contract. Closes on outside press and Escape.
 */
export function FilterPopover({
  label,
  valueLabel,
  align,
  children,
}: {
  /** The dimension's name — the chip's idle text ("Vehicle", "Price"). */
  label: string;
  /** The applied value ("BMW M4", "$100–$500") — inks the chip and replaces
   *  the label. Null/undefined means nothing applied. */
  valueLabel?: string | null;
  /** "end" right-aligns the panel to the chip — for chips near the row's
   *  right edge, where a left-anchored panel would overflow the viewport. */
  align?: "end";
  children: React.ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Compact: the panel tracks the trigger's live bottom edge — before the
  // row sticks, while it sticks, and through resizes. Wider widths let the
  // CSS anchor it. Closes on outside press and Escape (usePopover).
  const { open, setOpen } = usePopover({ root: rootRef, trigger: triggerRef, panel: panelRef, placement: "compact" });

  return (
    <div ref={rootRef} className={cx("fpop", align === "end" && "fpop--end")}>
      <button
        ref={triggerRef}
        type="button"
        className={cx("fbtn", valueLabel && "is-on")}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={valueLabel ? `${label} filter — ${valueLabel}` : `${label} filter`}
        onClick={() => setOpen((v) => !v)}
      >
        {valueLabel ?? label}
        <span className="fpop__caret" aria-hidden="true">
          ⌄
        </span>
      </button>
      {/* Mounted while closed so the fields keep submitting with the form. */}
      <div
        ref={panelRef}
        className="fpop__panel"
        role="group"
        aria-label={`${label} filter`}
        hidden={!open}
      >
        {children}
        <button type="submit" className="btn btn--live w-full">
          Apply
        </button>
      </div>
    </div>
  );
}
