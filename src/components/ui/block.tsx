import Link from "next/link";
import { createElement, type ComponentProps, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { Rv, type RvTag } from "@/components/livesheet";

type RvPassThrough = Omit<ComponentProps<typeof Rv>, "as" | "stagger" | "immediate" | "className" | "children">;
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
 * li; `form` when the whole block is one form; `button` when the whole
 * block is one choice to press (it gets `type="button"`).
 */
type BlockElement = "div" | "section" | "article" | "aside" | "li" | "form" | "button";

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
} & Omit<
  ComponentPropsWithoutRef<"section"> & ComponentPropsWithoutRef<"form"> & ComponentPropsWithoutRef<"button">,
  "className" | "children"
>;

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
      <Link href={href} className={cls} {...(rest as Omit<ComponentPropsWithoutRef<"a">, "href">)}>
        {children}
      </Link>
    );
  }
  if (reveal || stagger !== undefined || immediate) {
    return (
      // Every prop reaches the element: names, roles and test ids included.
      <Rv as={as as RvTag} stagger={stagger} immediate={immediate} {...(rest as RvPassThrough)} className={cls}>
        {children}
      </Rv>
    );
  }
  if (as === "button") return createElement("button", { type: "button", ...rest, className: cls }, children);
  return createElement(as, { ...rest, className: cls }, children);
}
