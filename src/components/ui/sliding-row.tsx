"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { cx } from "@/lib/format";
import { durations } from "@/lib/motion";
import { lessMovement } from "@/lib/motion/less-movement";

import { Ruler } from "./ruler";

/** How far the row is scrolled when it settles after a slide: to the start of
 *  the nearest card, or its very end when it is within 8px of it. */
export function settleAt({ scroll, max, stops }: { scroll: number; max: number; stops: number[] }): number {
  if (scroll > max - 8) return max;
  const nearest = stops.reduce((a, b) => (Math.abs(b - scroll) < Math.abs(a - scroll) ? b : a), 0);
  return Math.min(max, Math.max(0, nearest));
}

/**
 * A row of cards that slides on a phone (900px and down) and is a plain grid
 * on a wide screen. On a phone it runs to the screen's edges; size its cards
 * (in the page's own recipe) so the last one in view is plainly cut by the
 * edge, which with the Ruler under it is what says it slides.
 *
 * The Ruler's needle stands as far along its ticks as the row is scrolled.
 * Press or slide on the ticks and the row follows, then settles on a card.
 * `ruler={false}` leaves it out: no more than one needle is ever in view, so
 * a second row near one goes without. Never for choosing one of a few things
 * (a car, a filter), which must all be seen at once.
 *
 * The cards are ordinary links in a list, so the keyboard and a screen reader
 * need nothing more; the Ruler is for the eye and the finger.
 */
export function SlidingRow({
  label,
  ruler = true,
  className,
  children,
}: {
  /** The list's name for a screen reader. */
  label?: string;
  ruler?: boolean;
  /** The page's own grid for it on a wide screen, and its cards' width on a phone. */
  className?: string;
  /** `<li>`s. */
  children: ReactNode;
}) {
  const row = useRef<HTMLUListElement>(null);
  // null once measured with nothing to slide: the Ruler then goes.
  const [at, setAt] = useState<number | null>(0);
  const timer = useRef(0);

  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    // The Ruler goes, held or not: nothing else gives the row its stops back.
    if (max <= 1) el.style.scrollSnapType = "";
    setAt(max > 1 ? Math.min(1, Math.max(0, el.scrollLeft / max)) : null);
  }, []);

  useEffect(() => {
    const el = row.current;
    if (!el || !ruler) return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      watch.disconnect();
      el.removeEventListener("scroll", measure);
      window.clearTimeout(timer.current);
      el.style.scrollSnapType = "";
    };
  }, [measure, ruler]);

  const slide = (along: number | null) => {
    const el = row.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    window.clearTimeout(timer.current);
    if (along !== null) {
      // Snapping would fight the finger: it is off while the ticks are held.
      el.style.scrollSnapType = "none";
      el.scrollLeft = along * max;
      return;
    }
    const inset = parseFloat(getComputedStyle(el).paddingLeft) || 0;
    const from = el.getBoundingClientRect().left;
    const stops = [...el.children].map((card) => card.getBoundingClientRect().left - from + el.scrollLeft - inset);
    el.scrollTo({ left: settleAt({ scroll: el.scrollLeft, max, stops }), behavior: lessMovement() ? "auto" : "smooth" });
    timer.current = window.setTimeout(() => {
      el.style.scrollSnapType = "";
    }, durations.slide * 1000 + 100);
  };

  return (
    <>
      <ul ref={row} className={cx("sliderow", className)} aria-label={label}>
        {children}
      </ul>
      {ruler && at !== null && <Ruler at={at} onSlide={slide} className="sliderow__ruler" />}
    </>
  );
}
