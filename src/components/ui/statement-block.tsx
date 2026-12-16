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
 * with ("Needs you"). At most one on a page, as the Panel is.
 *
 * With no label the statement is the block's heading, for a block that says
 * one thing ("List **from your garage.**"). With `row` it is one short row:
 * the words at the left and the link at the right, as tall as the words.
 *
 * The statement may hold inline links (TextLink `inline`) when each counted
 * thing is its own way in ("**2 offers** waiting on you").
 */
export function StatementBlock({
  label,
  children,
  line,
  link,
  panel = false,
  row = false,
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
      <Statement as={label ? "p" : "h2"} size="xs" className="stmtblock__say">
        {children}
      </Statement>
      {line ? <p className="stmtblock__line">{line}</p> : null}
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
