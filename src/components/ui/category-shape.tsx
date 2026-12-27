import type { ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * CategoryShape — DESIGN.md, "Shape": each of the six categories has one
 * solid shape, and they are the only solid icons. Keyed by the category's
 * slug in `src/lib/marketplace/taxonomy.ts`; any other slug draws nothing.
 * Its size is its box (`className`, 24px by default) and its colour the
 * text's, so a chosen category's shape is black with its words.
 *
 * It is decoration beside the category's name, so it is hidden from screen
 * readers; give `label` only where the shape stands alone.
 */
const SHAPES: Record<string, ReactNode> = {
  // A cross
  performance: <path transform="rotate(45 12 12)" d="M9.3 1h5.4v8.3H23v5.4h-8.3V23H9.3v-8.3H1V9.3h8.3z" />,
  // An eight-sided nut
  engine: (
    <path
      fillRule="evenodd"
      d="M8.1 2h7.8L22 8.1v7.8L15.9 22H8.1L2 15.9V8.1zM12 8.3a3.7 3.7 0 1 0 0 7.4 3.7 3.7 0 0 0 0-7.4z"
    />
  ),
  // A square
  "exterior-body": <path d="M2.5 2.5h19v19h-19z" />,
  // A seat back: round at the top, flat at the bottom
  "interior-lighting": <path d="M2.5 21.5V12a9.5 9.5 0 0 1 19 0v9.5z" />,
  // Three bars, a little thicker than the gaps so the gaps stay open at 16px
  "brakes-suspension": <path d="M2 2h20v4.4H2zM2 9.8h20v4.4H2zM2 17.6h20V22H2z" />,
  // A disc
  "wheels-tires": <circle cx="12" cy="12" r="10" />,
};

/** The six category slugs that have a shape, in the catalogue's order. */
export const CATEGORY_SHAPES = Object.keys(SHAPES);

export function CategoryShape({
  category,
  label,
  className = "h-6 w-6",
}: {
  /** A category slug from the catalogue, such as "engine". */
  category: string;
  /** Only where the shape stands alone, with no name beside it. */
  label?: string;
  className?: string;
}) {
  const shape = SHAPES[category];
  if (!shape) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      className={cx("catshape", `catshape--${category}`, className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      focusable="false"
    >
      {shape}
    </svg>
  );
}
