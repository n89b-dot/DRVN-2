import { createElement, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * The column every page sits in. `full` is the standard page width; `wide`,
 * `medium` and `narrow` are the narrower columns for pages with less beside
 * each other. `as="main"` where the page owns the main landmark.
 */
export function PageFrame({
  width = "full",
  as = "div",
  className,
  children,
}: {
  width?: "full" | "wide" | "medium" | "narrow";
  as?: "div" | "main";
  /** Spacing and page hooks only (`pb-6`, `marketplace-page`). */
  className?: string;
  children: ReactNode;
}) {
  return createElement(
    as,
    { className: cx("wrap", width !== "full" && `wrap--${width}`, className) },
    children,
  );
}

/**
 * A page that is mostly one form (list a part, edit a listing): one column,
 * centred, with room under the form's save row. `narrow` for a short form.
 */
export function FormPage({
  width = "standard",
  className,
  children,
}: {
  width?: "standard" | "narrow";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cx(
        "mx-auto w-full px-5 pb-10",
        width === "narrow" ? "max-w-[720px]" : "max-w-[860px]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * Two things side by side on a wide screen, stacked on a phone. With `index`
 * a list of sections leads on the left and the chosen one fills the rest
 * (settings). With `aside` the main content leads and a summary sits on the
 * right in a third of the width (cart, checkout).
 */
export function SplitView({
  index,
  aside,
  as = "div",
  className,
  children,
}: (
  | { index: ReactNode; aside?: never }
  | { aside: ReactNode; index?: never }
) & {
  as?: "div" | "section";
  /** Alignment hooks only (`items-start`). */
  className?: string;
  children: ReactNode;
}) {
  if (index !== undefined) {
    return createElement(
      as,
      { className: cx("grid items-start gap-6 md:grid-cols-[200px_1fr]", className) },
      index,
      children,
    );
  }
  return createElement(as, { className: cx("grid gap-6 lg:grid-cols-[2fr_1fr]", className) }, children, aside);
}
