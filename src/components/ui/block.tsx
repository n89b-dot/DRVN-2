import Link from "next/link";
import { createElement, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { Rv, type RvTag } from "@/components/livesheet";
import { cx } from "@/lib/format";

/**
 * The raised box a page groups things in: a section of a form, a summary, a
 * list of rows. Every page draws its blocks with this, so the block's colour,
 * corners and padding change in one place.
 *
 * - `quiet` — a block that sits back: a summary beside the main content, a
 *   side list.
 * - `reveal` / `stagger` — the block rises in as it scrolls into view
 *   (`Rv`). `stagger` is its place in a run of blocks; giving it implies
 *   `reveal`.
 * - `href` — the whole block is one link.
 *
 * `as` keeps the element's meaning: div (default), section, article, aside,
 * li.
 */
type BlockElement = "div" | "section" | "article" | "aside" | "li";

type BlockProps = {
  as?: BlockElement;
  quiet?: boolean;
  reveal?: boolean;
  stagger?: number;
  /** Render a revealed block settled, with no hidden first frame. */
  immediate?: boolean;
  href?: string;
  /** Layout only: margins, grid, sticky position. */
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"section">, "className" | "children">;

export function Block({
  as = "div",
  quiet = false,
  reveal = false,
  stagger,
  immediate,
  href,
  className,
  children,
  ...rest
}: BlockProps) {
  const cls = cx("tile", quiet && "tile--deep", href && "tile--hover block", className);
  if (href) {
    return (
      <Link href={href} className={cls} id={rest.id}>
        {children}
      </Link>
    );
  }
  if (reveal || stagger !== undefined || immediate) {
    return (
      <Rv as={as as RvTag} stagger={stagger} immediate={immediate} id={rest.id} style={rest.style} className={cls}>
        {children}
      </Rv>
    );
  }
  return createElement(as, { ...rest, className: cls }, children);
}
