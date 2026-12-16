import Link from "next/link";
import { Children, isValidElement, type ReactNode } from "react";

import { Badge, Media } from "@/components/ui";
import { cx } from "@/lib/format";
import { formatPrice } from "@/lib/marketplace/taxonomy";

/** "$1,300" as the mark ("$", "-$") and the figure, for the two tones. */
function twoTone(cents: number): [string, string] {
  const text = formatPrice(cents);
  const first = text.search(/\d/);
  return first < 0 ? ["", text] : [text.slice(0, first), text.slice(first)];
}

/**
 * One offer in the offers list: a white card led by the amount, large and
 * in two tones (the mark grey, the figure black), then how it stands
 * against the asking price, the part, who and when, and its state.
 *
 * `leadCents` is the figure the offer stands at (`liveAmountCents`): the
 * counter when one stands, whatever the state, so the row leads with it and
 * keeps the buyer's offer under it in its smaller line (`offeredCents`). The percentage is the lead against asking. A text size in
 * the row, not a Readout: the open offer's Readout leads its own page.
 * `active` is the offer open beside the list, drawn black.
 */
export function OfferRow({
  href,
  active = false,
  photo,
  title,
  leadCents,
  offeredCents,
  askingCents,
  meta,
  flag,
  status,
}: {
  href: string;
  active?: boolean;
  photo?: string | null;
  /** The part's title. */
  title: string;
  leadCents: number;
  /** The buyer's latest offer, when a counter stands and leads the row. */
  offeredCents?: number | null;
  askingCents: number | null;
  /** Who and when: "Lena Park offered · Today". */
  meta: ReactNode;
  /** What is waiting on the reader ("Needs you"), as a live tag. */
  flag?: string | null;
  /** The state: a StatusChip. */
  status?: ReactNode;
}) {
  const [mark, figure] = twoTone(leadCents);
  const gap = askingCents && askingCents > 0 ? Math.round(((leadCents - askingCents) / askingCents) * 100) : null;
  const against = [
    offeredCents != null && offeredCents !== leadCents ? `Offered ${formatPrice(offeredCents)}` : null,
    askingCents != null ? `on ${formatPrice(askingCents)}` : null,
    gap ? (gap > 0 ? `+${gap}%` : `−${Math.abs(gap)}%`) : null,
  ].filter(Boolean);
  return (
    <Link href={href} className={cx("offerrow", active && "is-on")} aria-current={active ? "page" : undefined}>
      <span className="offerrow__img">
        <Media src={photo ?? undefined} alt="" fallback="part" role="row" className="h-full w-full" />
      </span>
      <span className="offerrow__body">
        {flag && (
          <span className="offerrow__flag">
            <Badge tone="live">{flag}</Badge>
          </span>
        )}
        <span className="offerrow__amount">
          <span className="offerrow__mark">{mark}</span>
          {figure}
        </span>
        {against.length > 0 && <span className="offerrow__against">{against.join(" · ")}</span>}
        <span className="offerrow__title">{title}</span>
        <span className="offerrow__meta">{meta}</span>
        {status && <span className="offerrow__state">{status}</span>}
      </span>
    </Link>
  );
}

/** OfferRows, a step apart: each child is one OfferRow. */
export function OfferList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul className="offerrows" aria-label={label}>
      {Children.toArray(children).map((row, i) => (
        <li key={isValidElement(row) && row.key != null ? row.key : i}>{row}</li>
      ))}
    </ul>
  );
}
