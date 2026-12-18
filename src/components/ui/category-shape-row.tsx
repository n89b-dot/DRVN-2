"use client";

import { useEffect, useRef } from "react";

import { cx } from "@/lib/format";

import { CATEGORY_SHAPES, CategoryShape } from "./category-shape";

/**
 * CategoryShapeRow — the six category shapes together, as a mark: Home's
 * ending names what is for sale in the catalogue's own six shapes. With a
 * category chosen, the others step back and the chosen one stays in ink.
 *
 * `reveal` (DESIGN.md, Movement: Close): the shapes rise and turn into place,
 * one after another, the first time the row comes into view. With less
 * movement asked for they are simply there.
 *
 * It is decoration: hidden from screen readers. Two rows of three wide, one
 * row on a phone.
 */
export function CategoryShapeRow({
  chosen = null,
  reveal = false,
  className,
}: {
  /** The chosen category's slug; the other five step back. */
  chosen?: string | null;
  /** Rise and turn into place when first seen. */
  reveal?: boolean;
  /** Layout only. */
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = ref.current;
    if (!reveal || !row) return;
    // Marked on the element itself: nothing else draws from it.
    const seen = () => row.classList.add("is-seen");
    if (typeof IntersectionObserver === "undefined") return seen();
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        seen();
        watch.disconnect();
      },
      { threshold: 0.35 }
    );
    watch.observe(row);
    return () => watch.disconnect();
  }, [reveal]);

  return (
    <div ref={ref} className={cx("shaperow", reveal && "shaperow--reveal", className)} aria-hidden="true">
      {CATEGORY_SHAPES.map((slug) => (
        <span key={slug} className={cx("shaperow__s", chosen && chosen !== slug && "is-off")}>
          <CategoryShape category={slug} className="shaperow__shape" />
        </span>
      ))}
    </div>
  );
}
