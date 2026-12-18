import { createElement, type ReactNode } from "react";

import { cx } from "@/lib/format";

import { TextLink } from "./text-link";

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
  /** Spacing and page hooks only (`pb-6`). */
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
        // The page's own gutter (`.wrap`), so a form page's edges line up with
        // every other page's and the logo's; the widths keep the same column
        // inside it (680px and 820px at full width).
        "wrap w-full pb-10",
        width === "narrow" ? "max-w-[760px]" : "max-w-[900px]",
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
 *
 * With `inbox` a list sits beside the one thing open (Messages, an offer
 * beside the offers list), which is one white block. When the content has
 * 860px of room (its own width, so the side menu counts) the list sticks at
 * the top and scrolls on its own beside it. Narrower, only one shows, and
 * the route says which: `show="list"` (nothing is open: the pane holds what
 * to say instead, shown only beside the list) or `show="detail"` (the list
 * goes, and `back` is a link to it, drawn only then). `head` sits above
 * both and switches with them: with `show="detail"` it shows only beside
 * the list, so a phone's open conversation starts at `back`. With
 * `show="list"` and `peek`, the pane holds a thing open as it is (Messages'
 * newest conversation), still shown only beside the list.
 */
export function SplitView(
  props:
    | {
        index: ReactNode;
        aside?: never;
        inbox?: never;
        as?: "div" | "section";
        /** Alignment hooks only (`items-start`). */
        className?: string;
        children: ReactNode;
      }
    | {
        aside: ReactNode;
        index?: never;
        inbox?: never;
        as?: "div" | "section";
        className?: string;
        children: ReactNode;
      }
    | {
        /** The list. */
        inbox: ReactNode;
        index?: never;
        aside?: never;
        /** Which one a narrow screen shows. */
        show: "list" | "detail";
        /** The pane's name ("Conversation with Kaito"). */
        paneLabel: string;
        /** `detail` only: the way back to the list on a phone. */
        back?: { href: string; label: string };
        /** Above the two (the list's statement). With `show="detail"` it
         *  goes when the list does. */
        head?: ReactNode;
        /** `list` only: what the pane says while nothing is open starts at
         *  its top (a block of words), not in its middle (a one-line prompt). */
        idleTop?: boolean;
        /** `list` only: the pane holds a thing open (the newest), drawn as
         *  an open one is, beside the list only. */
        peek?: boolean;
        /** The pane: the thing open, or with `show="list"` what to say
         *  while nothing is. */
        children: ReactNode;
      },
) {
  if ("show" in props) {
    const { inbox, show, paneLabel, back, head, idleTop = false, peek = false, children } = props;
    return (
      <div className="splitinbox-room">
        {head ? <div className={cx("splitinbox__head", show === "detail" && "splitinbox__head--detail")}>{head}</div> : null}
        <div className={cx("splitinbox", show === "list" ? "splitinbox--list" : "splitinbox--detail")}>
          <aside className="splitinbox__list">{inbox}</aside>
          <section className="splitinbox__pane" aria-label={paneLabel}>
            {show === "detail" && back ? (
              <TextLink href={back.href} press className="splitinbox__back">
                ← {back.label}
              </TextLink>
            ) : null}
            {show === "list" && !peek ? <div className={cx("splitinbox__empty", idleTop && "splitinbox__empty--top")}>{children}</div> : children}
          </section>
        </div>
      </div>
    );
  }
  const { as = "div", className, children } = props;
  if (props.index !== undefined) {
    return createElement(
      as,
      { className: cx("grid grid-cols-[minmax(0,1fr)] items-start gap-6 md:grid-cols-[200px_minmax(0,1fr)]", className) },
      props.index,
      children,
    );
  }
  return createElement(as, { className: cx("grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]", className) }, children, props.aside);
}
