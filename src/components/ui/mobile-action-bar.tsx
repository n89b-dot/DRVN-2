import type { ReactNode } from "react";

import { cx } from "@/lib/format";
import { SectionLabel } from "./section-label";

/**
 * Persistent compact-screen action bar — the `.buybar` recipe as a
 * component. Fixed to the bottom with safe-area padding; the stylesheet
 * reserves matching body clearance (`body:has(.buybar…)`) so the page's last
 * content stays reachable, and retires the bar exactly where the page's real
 * controls regain a column (901px `phone`, 981px plain, 1024px `wide`).
 *
 * For the highest-value action on a transaction surface only — cart
 * checkout, PDP buy. Not a general sticky-toolbar primitive.
 */
export function MobileActionBar({
  label,
  totalLabel = "Total",
  total,
  ship,
  wide = false,
  phone = false,
  tucked = false,
  testId = "action-bar",
  className,
  children,
}: {
  /** Accessible name for the bar region ("Checkout"). */
  label: string;
  totalLabel?: string;
  /** Formatted amount shown large in the total block. */
  total: ReactNode;
  /** Optional second line under the amount (shipping note). */
  ship?: ReactNode;
  /** `wide` keeps the bar through tablet widths (to 1024px) for pages whose
   *  side column only returns at `lg` — cart, checkout. */
  wide?: boolean;
  /** Goes with the phone's frame: shown up to 900px (PHONE_FRAME_MAX), where
   *  the page has no side column, and gone from 901px. The part page. */
  phone?: boolean;
  /** Slid away below the screen and out of reach (`inert`) while the page's
   *  own controls are in view: the part page's buy bar shows only once its
   *  buttons have scrolled away, so the same button is never on screen twice. */
  tucked?: boolean;
  /** The bar's test id ("buy-bar" on the part page). */
  testId?: string;
  className?: string;
  /** The action — a ButtonLink or Button, usually variant="live". */
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      className={cx("buybar", wide && "buybar--wide", phone && "buybar--phone", className)}
      aria-label={label}
      data-testid={testId}
      data-hidden={tucked ? "true" : undefined}
      inert={tucked}
    >
      <span className="buybar__total">
        <SectionLabel>{totalLabel}</SectionLabel>
        <span className="buybar__price">{total}</span>
        {ship && <span className="buybar__ship">{ship}</span>}
      </span>
      {children}
    </div>
  );
}
