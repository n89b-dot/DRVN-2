import type { ReactNode } from "react";

import { cx } from "@/lib/format";
import { Block } from "./block";
import { Panel } from "./panel";
import { SectionLabel } from "./section-label";
import { Statement } from "./statement";
import { TextLink } from "./text-link";

/**
 * StatementBlock — a figure about your own things said as a sentence, not a
 * large number (the Tuner README, "Counts": "your own shop is statements";
 * DESIGN.md, a Readout is never a number of parts). A label, a small
 * two-tone Statement ("**4 parts** for sale."), one grey line held to two
 * lines, and one arrow link pinned to the foot.
 *
 * With `panel` it is drawn as the page's Panel: the one thing the page leads
 * with ("Needs you"), its statement at the lead size (32, then 40 wide). At
 * most one on a page, as the Panel is.
 *
 * With no label the statement is the block's heading, for a block that says
 * one thing ("List **from your garage.**"). With `row` it is one short row:
 * the words at the left and the link at the right, as tall as the words.
 *
 * `more` sits under the line, before the link: the things the block is
 * about, as pills (the member's cars under "List **from your garage.**").
 */
export function StatementBlock({
  label,
  children,
  line,
  link,
  panel = false,
  row = false,
  more,
  className,
}: {
  /** What the block is about ("Live listings"): the block's heading. With
   *  none, the statement is the heading ("List **from your garage.**"). */
  label?: string;
  /** The statement: the words that carry it in `<strong>`. */
  children: ReactNode;
  /** One grey line under it, held to two lines. */
  line?: ReactNode;
  /** The way to what it is about, at the block's foot. */
  link?: { href: string; label: string };
  /** Drawn as the page's Panel (black; white in dark). */
  panel?: boolean;
  /** One short row: the words at the left, the link at the right. */
  row?: boolean;
  /** Under the line, before the link: the things it is about, as pills. */
  more?: ReactNode;
  /** Layout only: grid placement. */
  className?: string;
}) {
  const body = (
    <>
      {label ? (
        <SectionLabel as="h2" variant="heading" className="stmtblock__label">
          {label}
        </SectionLabel>
      ) : null}
      <Statement as={label ? "p" : "h2"} size={panel ? "m" : "xs"} className="stmtblock__say">
        {children}
      </Statement>
      {line ? <p className="stmtblock__line">{line}</p> : null}
      {more ? <div className="stmtblock__more">{more}</div> : null}
      {link ? (
        <TextLink href={link.href} press className="stmtblock__go">
          {link.label} →
        </TextLink>
      ) : null}
    </>
  );
  return panel ? (
    <Panel className={cx("stmtblock", row && "stmtblock--row", className)}>{body}</Panel>
  ) : (
    <Block as="section" className={cx("stmtblock", row && "stmtblock--row", className)}>
      {body}
    </Block>
  );
}
