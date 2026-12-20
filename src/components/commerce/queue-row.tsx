import Link from "next/link";
import type { ReactNode } from "react";

import { ObjectRow } from "@/components/ui";

/**
 * One case waiting in a staff queue (Tuner 7.3): the thing and its
 * reference, who and why, the person's own words, and at the right the money,
 * how long it has waited and its state. The whole row opens the record; the
 * actions live there, so nothing in the row is a control. Built on ObjectRow.
 *
 * `controls` is for a queue's own bookkeeping that moves no money and needs
 * no reason (claim a case, label it): they sit under the words, the row is
 * no longer one link, and its title opens the record instead.
 *
 * `titleOpens` does the same without controls, for a row whose `who` holds
 * links of its own (a dispute's buyer and seller, to their pages): a link
 * can't sit inside the link a whole row would be.
 */
export function QueueRow({
  href,
  title,
  reference,
  who,
  quote,
  money,
  age,
  state,
  controls,
  titleOpens = false,
  testId,
  itemKey,
}: {
  /** The record this case opens. */
  href: string;
  /** The thing: a part, an order, a listing. */
  title: ReactNode;
  /** Its short reference, after the title in grey ("a1b2c3d4"). */
  reference?: string;
  /** Who and why, plain words ("Marisol against Tommy · Not as described"). */
  who?: ReactNode;
  /** The person's own words, quoted. */
  quote?: string | null;
  /** The money at stake, at the right. */
  money?: ReactNode;
  /** How long it has waited ("4 days"). */
  age?: ReactNode;
  /** Its state: a StatusChip, the one dot in the row. */
  state?: ReactNode;
  /** Bookkeeping under the words (Claim, Label); the title then opens the record. */
  controls?: ReactNode;
  /** The title opens the record, not the whole row: `who` holds links. */
  titleOpens?: boolean;
  /** A test id for the row ("report-row"). */
  testId?: string;
  /** Its name in a list that narrows (ObjectRow's `itemKey`): the record's id,
   *  where two rows can open the same thing (two reports on one part). */
  itemKey?: string;
}) {
  const titleLink = Boolean(controls) || titleOpens;
  return (
    <ObjectRow
      href={titleLink ? undefined : href}
      testId={testId}
      itemKey={itemKey}
      className="queuerow"
      actionsUnder
      title={
        <>
          {titleLink ? (
            <Link href={href} className="hover:text-ink">
              {title}
            </Link>
          ) : (
            title
          )}
          {reference && <span className="queuerow__ref"> {reference}</span>}
        </>
      }
      meta={who}
      actions={
        money != null || age != null || state != null ? (
          <span className="queuerow__end">
            {money != null && <span className="queuerow__money">{money}</span>}
            {age != null && <span className="queuerow__age">{age}</span>}
            {state}
          </span>
        ) : undefined
      }
    >
      {quote && <span className="queuerow__quote">“{quote}”</span>}
      {controls && <div className="queuerow__controls">{controls}</div>}
    </ObjectRow>
  );
}
