import Link from "next/link";
import { createElement, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

import { Media } from "./primitives";
import { MEDIA_SIZES } from "./media-sizes";

type RowTextElement = "p" | "span" | "div" | "h3" | "td" | "li";

/**
 * The name of the thing a row is about: a part, a person, an order. With
 * `href` it is the link into that thing. Used by `ObjectRow`, and on its own
 * in rows that are laid out differently (tables, job lists).
 */
export function RowTitle({
  as = "p",
  href,
  className,
  children,
  ...rest
}: {
  as?: RowTextElement;
  href?: string;
  /** Layout only: truncation, display, margins. */
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"p">, "className" | "children">) {
  if (href) {
    return (
      <Link
        href={href}
        className={cx("order__name hover:text-ink", className)}
        {...(rest as Omit<ComponentPropsWithoutRef<"a">, "href">)}
      >
        {children}
      </Link>
    );
  }
  return createElement(as, { ...rest, className: cx("order__name", className) }, children);
}

/**
 * The detail line under a row's title: price, date, who, state. `tone`
 * colours it when the line itself is the news: `attention` for something
 * waiting on the member, `ok` for something settled.
 */
export function RowMeta({
  as = "p",
  tone,
  className,
  children,
  ...rest
}: {
  as?: RowTextElement;
  tone?: "attention" | "ok";
  /** Layout only: margins, display, truncation. */
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"p">, "className" | "children">) {
  return createElement(
    as,
    {
      ...rest,
      className: cx(
        "order__meta",
        tone === "attention" && "text-ink",
        tone === "ok" && "text-ok",
        className,
      ),
    },
    children,
  );
}

/**
 * The `.order` dense-row recipe as a structural contract — leading media
 * plate, name, dim meta line, trailing actions — inside a `.rowlist`.
 * The row every collection surface (saved, cart, checkout items, payment
 * methods, inbox, task lists) previously re-typed by hand.
 *
 * This is the *structural* row. Object-specific compositions (a seller's
 * listing, an offer, an order line) layer on top of it in the domain layer;
 * business meaning never lives here.
 */
export function ObjectRow({
  href,
  onClick,
  as: Tag = "div",
  state,
  media,
  mediaHref,
  leading,
  title,
  meta,
  actions,
  actionsUnder = false,
  testId = "object-row",
  below,
  more,
  quiet = false,
  itemKey,
  className,
  children,
}: {
  /** Makes the whole row a navigation (`<Link className="order">`). */
  href?: string;
  /** Makes the whole row a button that does something here (choose one of
   *  several). Its words are its name; keep `actions` empty. */
  onClick?: () => void;
  /** Row element when not a link — "div", "li", or "label" (radio rows). */
  as?: "div" | "li" | "label";
  /** Lifecycle tint: `is-done`, `is-gone`, `is-invalid`. */
  state?: "done" | "gone" | "invalid";
  /** Leading media — `{src, alt}` renders the `.order__img` plate (with the
   *  undrawn fallback); use `leading` instead for an Avatar or custom node. */
  media?: { src?: string; alt: string; focal?: { x: number | null; y: number | null } | null };
  /** Wraps the media plate in its own link (rows whose body isn't a link). */
  mediaHref?: string;
  /** Custom leading node (e.g. `<Avatar/>`) when `media` doesn't fit. */
  leading?: ReactNode;
  title?: ReactNode;
  meta?: ReactNode;
  /** Trailing slot (`.order__actions`) — chips, forms, `quiet` buttons. */
  actions?: ReactNode;
  /** On a phone, the trailing slot drops under the text instead of taking a
   *  column from it. For a trailing figure or state (an order's payout, an
   *  offer's status), which had squeezed a part's title to a few words. */
  actionsUnder?: boolean;
  /** The row's buttons, on a line of their own under its text (My
   *  listings' See the offer, Edit). On a phone the line starts at the
   *  row's left edge, under the photo. Not for a row that is a link or a
   *  button. */
  below?: ReactNode;
  /** The row's round More, at the right end of the `below` line. */
  more?: ReactNode;
  /** On grey instead of white: a single row on a white block (the part an
   *  offer is about), where a white row would vanish or sit in a grey card. */
  quiet?: boolean;
  className?: string;
  /** The row's test id, for a row a test finds by what it is ("report-row"). */
  testId?: string;
  /** The row's name in a list that narrows (`data-key`, Narrowing): for rows
   *  whose first links can go to the same place (two unpaid orders both to
   *  checkout). Without it a row is known by where its first link goes. */
  itemKey?: string;
  /** Extra direct children after the meta line (rare). */
  children?: ReactNode;
}) {
  // `.order`'s child rule (`> *:not(.order__img):not(.order__actions)`) makes
  // any other direct child the flexing body — so the media *wrapper* must be
  // the element carrying `.order__img`, link or not.
  const plate = media ? (
    mediaHref ? (
      <Link href={mediaHref} className="order__img">
        <Media src={media.src} alt={media.alt} className="h-full w-full" sizes={MEDIA_SIZES.row} focal={media.focal} />
      </Link>
    ) : (
      <Media src={media.src} alt={media.alt} className="order__img" sizes={MEDIA_SIZES.row} focal={media.focal} />
    )
  ) : (
    leading ?? null
  );

  // Name over meta, as one text column. As two sibling flex children they
  // sat side by side on desktop (the price floating mid-row) and landed in
  // different grid columns on phones — which is why callers took to nesting
  // meta spans inside `title`, where they inherited the name's weight.
  const hasMeta = meta !== undefined && meta !== null;
  // Inside a button only phrasing content is allowed: spans, drawn as blocks.
  const inline = Boolean(onClick);
  const rowTitle =
    title !== undefined &&
    (inline ? (
      <RowTitle as="span" className="block">
        {title}
      </RowTitle>
    ) : (
      <RowTitle>{title}</RowTitle>
    ));
  const text = hasMeta ? (
    inline ? (
      <span className="min-w-0">
        {rowTitle}
        <RowMeta as="span" className="block">
          {meta}
        </RowMeta>
        {children}
      </span>
    ) : (
      <div className="min-w-0">
        {rowTitle}
        <RowMeta>{meta}</RowMeta>
        {children}
      </div>
    )
  ) : (
    <>
      {rowTitle}
      {children}
    </>
  );
  const body = (
    <>
      {plate}
      {text}
      {actions && <div className="order__actions">{actions}</div>}
      {(below || more) && (
        <div className="order__below">
          {below}
          {more && <span className="order__more">{more}</span>}
        </div>
      )}
    </>
  );

  const rowClass = cx("order", state && `is-${state}`, actionsUnder && "order--under", quiet && "order--quiet", className);
  if (href) {
    return (
      <Link href={href} className={rowClass} data-testid={testId} data-key={itemKey}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className={rowClass} data-testid={testId} data-key={itemKey} onClick={onClick}>
        {body}
      </button>
    );
  }
  return <Tag className={rowClass} data-testid={testId} data-key={itemKey}>{body}</Tag>;
}
