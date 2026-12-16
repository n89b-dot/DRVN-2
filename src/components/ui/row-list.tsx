import { createElement, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * Rows ruled one under the other inside a block: orders, offers, jobs. Its
 * rows (ObjectRow and the like) lose their own plate and gain a rule
 * between them; the first has none.
 */
export function RowList({
  as = "div",
  className,
  children,
  ...rest
}: {
  /** A plain block (default), or a list when the rows are list items. */
  as?: "div" | "ul" | "ol";
  /** Layout only: margins. */
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"div">, "className" | "children">) {
  return createElement(as, { ...rest, className: cx("rowlist", className), children });
}
