import Link from "next/link";
import type { ReactNode } from "react";

import { Avatar, Media, Said, SectionLabel } from "@/components/ui";
import { cx } from "@/lib/format";

/**
 * Person-first messaging, the DRVN side (20260928). A conversation is one
 * person; the orders and offers between you are its deals. These render a
 * person's inbox row, a deal as a chip or a card, and a live offer inside the
 * thread. They know deals exist; they don't fetch or decide anything.
 */

export type DealTone = "move" | "ok" | "quiet";

/**
 * The head of a conversation: the person's avatar and name, a grey line
 * under it ("@kaito · 3 deals with you · 1 open") and `end` on the right.
 * The name is an h2 under the page's own statement, or the page's h1 where
 * the conversation is the page (`level`).
 */
export function ConversationHead({
  name,
  avatar,
  sub,
  end,
  level = "h2",
}: {
  name: string;
  avatar?: string | null;
  sub?: string | null;
  /** On the right: the way to their profile, Report and Block, or one More. */
  end?: ReactNode;
  level?: "h1" | "h2";
}) {
  const Heading = level;
  return (
    <header className="convhead">
      <Avatar size="md" src={avatar} name={name} />
      <span className="convhead__who">
        <Heading className="convhead__name">{name}</Heading>
        {sub ? <span className="convhead__sub">{sub}</span> : null}
      </span>
      {end ? <span className="convhead__end">{end}</span> : null}
    </header>
  );
}

/** Which side you're on, which part, where it stands. `move` = your turn.
 *  `plain` says it as words on a line, unfilled (an inbox row's one line
 *  under the name); `more` adds "+N" for the other deals between you. */
export function DealChip({
  side,
  title,
  label,
  tone = "quiet",
  plain = false,
  more = 0,
}: {
  side: "buying" | "selling";
  title: string;
  label: string;
  tone?: DealTone;
  plain?: boolean;
  more?: number;
}) {
  return (
    <span
      className={cx(
        "dealchip",
        plain && "dealchip--plain",
        tone === "move" && "dealchip--move",
        tone === "ok" && "dealchip--ok",
      )}
    >
      <span className="dealchip__side">{side === "buying" ? "Buying" : "Selling"}</span>
      <span aria-hidden="true">·</span>
      <span className="dealchip__title">{title}</span>
      <span aria-hidden="true">·</span>
      <span className="dealchip__label"><Said words={label}>{label}</Said></span>
      {more > 0 ? <span className="dealchip__more">+{more}</span> : null}
    </span>
  );
}

/** One person in the inbox, in two lines: who and when, then the deal
 *  between you (a plain DealChip) or, with none, the last thing said. */
export function ConversationRow({
  href,
  active = false,
  peek = false,
  name,
  avatar,
  when,
  whenLabel,
  preview,
  unread = 0,
  deals,
}: {
  href: string;
  /** The conversation open beside the list. */
  active?: boolean;
  /** `active`, but only shown beside the list (the newest, open on a wide
   *  screen without being read): a phone's list draws it as any other row. */
  peek?: boolean;
  name: string;
  avatar?: string | null;
  when?: string | null;
  whenLabel?: ReactNode;
  preview: ReactNode;
  unread?: number;
  /** A plain DealChip: said in place of the preview. */
  deals?: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cx("convrow", active && "is-on", active && peek && "is-peek", unread > 0 && "is-unread")}
      aria-current={active && !peek ? "page" : undefined}
    >
      <span className="convrow__avatar">
        <Avatar size="sm" src={avatar} name={name} />
      </span>
      <span className="convrow__body">
        <span className="convrow__top">
          <span className="convrow__name">{name}</span>
          {/* The date, then the unread dot at the row's right edge. */}
          <span className="convrow__end">
            {when && (
              <time dateTime={when} className="convrow__when">
                {whenLabel}
              </time>
            )}
            {unread > 0 && <span className="convrow__dot" role="img" aria-label={`${unread} unread`} />}
          </span>
        </span>
        {deals ? <span className="convrow__deals">{deals}</span> : <span className="convrow__preview">{preview}</span>}
      </span>
    </Link>
  );
}

/** A deal in the conversation header: part, side and state, price, one action. */
export function DealCard({
  href,
  title,
  eyebrow,
  amount,
  image,
  tone = "quiet",
  action,
}: {
  href: string;
  title: string;
  /** "Selling · Paid" */
  eyebrow: string;
  amount: ReactNode;
  image?: string | null;
  tone?: DealTone;
  /** A ButtonLink — "Mark shipped", "Finish checkout". */
  action?: ReactNode;
}) {
  return (
    <div className={cx("dealcard", tone === "move" && "dealcard--move")}>
      <Media src={image ?? undefined} alt={title} className="dealcard__img" role="row" />
      <span className="dealcard__text">
        <span className="dealcard__eyebrow">{eyebrow}</span>
        <Link href={href} className="dealcard__title">
          {title}
        </Link>
        <span className="dealcard__amount">{amount}</span>
      </span>
      {action}
    </div>
  );
}

/** A live offer inside the conversation, with its decision where it's discussed. */
export function OfferCard({
  eyebrow,
  amount,
  note,
  rule,
  move = false,
  block = false,
  children,
}: {
  /** Who and where it stands. Left out where the page already says it
   *  (the offer page's head). */
  eyebrow?: ReactNode;
  /** Left out where the page already leads with the amount (the offer
   *  page's figure). */
  amount?: ReactNode;
  note?: ReactNode;
  /** The rule under the choices, as the offer page draws it: how long is
   *  left, and what a counter can be. */
  rule?: ReactNode;
  /** It's the reader's decision. */
  move?: boolean;
  /** Full-width plate on a record page (the offer page) instead of a
   *  centred card inside a conversation. */
  block?: boolean;
  /** The actions. */
  children?: ReactNode;
}) {
  return (
    <div className={cx("offercard", move && "offercard--move", block && "offercard--block")}>
      {(eyebrow != null || amount != null) && (
        <div className="offercard__top">
          {eyebrow != null && <SectionLabel>{eyebrow}</SectionLabel>}
          {amount != null && <span className="offercard__amount">{amount}</span>}
        </div>
      )}
      {note && <p className="offercard__note">{note}</p>}
      {children}
      {rule && <p className="offercard__note">{rule}</p>}
    </div>
  );
}
