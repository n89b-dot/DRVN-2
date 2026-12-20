"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { cx } from "@/lib/format";
import { SectionLabel } from "./section-label";

/**
 * Persistent compact-screen action bar — the `.buybar` recipe as a
 * component. Fixed to the bottom with safe-area padding. The page keeps its
 * last content reachable above it (`body:has(.buybar…)`), and the room it
 * keeps is the bar's own height, measured, plus 16px of air
 * (`--buybar-room`): a bar that grows, with a longer price or a second
 * line, takes its room with it. Until the bar is measured the room is the
 * bottom-surface contract's 80px. The bar retires exactly where the page's
 * real controls regain a column (901px `phone`, 981px plain, 1024px `wide`).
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
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = bar.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty("--buybar-room", `${Math.ceil(element.getBoundingClientRect().height) + 16}px`);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--buybar-room");
    };
  }, []);
  return (
    <div
      ref={bar}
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
