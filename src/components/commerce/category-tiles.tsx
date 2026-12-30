import Image from "next/image";

import { CategoryShape, TileLink } from "@/components/ui";
import { cx } from "@/lib/format";
import { categoryHref } from "@/lib/marketplace/state";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";

/**
 * The six categories as ways into the Marketplace: each one's solid shape
 * (CategoryShape) over its name, three across, every tile a link to that
 * category.
 *
 * `large` (the front door) lays a photographed part on each shape: a part
 * cut out of its background, standing for the category. It is never shown
 * as a part for sale: no price, no seller, and the photograph is decoration
 * (the name says where the link goes). Each part sits on the shape tone
 * that keeps it visible in both themes: `a` for bare metal, `b` for black.
 *
 * `plain` is the shapes alone, for a place that only needs the way in.
 *
 * `block` (the Marketplace's front) sets each shape on a white block with its
 * name under it, six across and three on a phone, in the catalogue's own
 * order. There a car may be chosen: `hrefFor` carries it, and a category
 * with nothing for it is `unavailable`, dimmed and opening nothing.
 */

type Tone = "a" | "b";

/** Each category's photographed part (`public/door/`). Where it sits on its
 *  shape is the stylesheet's (`.shapetile--<slug>`), from the Tuner drawing. */
const PARTS: Record<string, { src: string; width: number; height: number; tone: Tone }> = {
  engine: { src: "/door/part-turbo.webp", width: 600, height: 595, tone: "a" },
  "wheels-tires": { src: "/door/part-wheel.webp", width: 600, height: 600, tone: "b" },
  performance: { src: "/door/part-exhaust.webp", width: 600, height: 562, tone: "a" },
  "interior-lighting": { src: "/door/part-seat.webp", width: 478, height: 600, tone: "b" },
  "brakes-suspension": { src: "/door/part-coilover.webp", width: 578, height: 600, tone: "a" },
  "exterior-body": { src: "/door/part-wing.webp", width: 600, height: 354, tone: "b" },
};

/** The order the drawing gives them, so the two tones alternate. */
const ORDER = ["engine", "wheels-tires", "performance", "interior-lighting", "brakes-suspension", "exterior-body"];

export function CategoryTiles({
  size = "plain",
  label = "Categories",
  hrefFor = (slug) => categoryHref({}, slug),
  unavailable = [],
}: {
  size?: "plain" | "large" | "block";
  /** The list's name for screen readers. */
  label?: string;
  /** Where a category's tile goes, by its slug. */
  hrefFor?: (slug: string) => string;
  /** The slugs known to have nothing behind them. */
  unavailable?: readonly string[];
}) {
  const categories = size === "block" ? CATEGORIES : ORDER.flatMap((slug) => CATEGORIES.filter((c) => c.slug === slug));
  return (
    <ul className={cx("shapetiles", size !== "plain" && `shapetiles--${size}`)} aria-label={label}>
      {categories.map((category) => {
        const part = size === "large" ? PARTS[category.slug] : undefined;
        return (
          <li key={category.slug}>
            <TileLink
              href={hrefFor(category.slug)}
              unavailable={unavailable.includes(category.slug)}
              className={cx("shapetile", part && `shapetile--${part.tone} shapetile--${category.slug}`)}
            >
              <span className="shapetile__fig">
                <CategoryShape category={category.slug} className="shapetile__shape" />
                {part && (
                  <Image
                    className="shapetile__part"
                    src={part.src}
                    alt=""
                    width={part.width}
                    height={part.height}
                    sizes="(max-width: 640px) 30vw, 180px"
                  />
                )}
              </span>
              <span className="shapetile__name">{category.label}</span>
            </TileLink>
          </li>
        );
      })}
    </ul>
  );
}
