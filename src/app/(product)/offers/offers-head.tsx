import { SectionLabel, Statement } from "@/components/ui";

import { OffersAttention } from "./offers-list";

/**
 * Offers' head, above the list and the open offer alike, as Messages draws
 * its own: the label with what waits on the reader, the statement and its
 * line. The h1 on /offers; a `p` on /offers/[id], where the offer is the h1.
 * Wide, it stays put when an offer opens, so the list never jumps up.
 */
export function OffersHead({ waiting, as }: { waiting: number | null; as: "h1" | "p" }) {
  return (
    <header className="mb-3 grid gap-2 pt-4">
      <SectionLabel>
        Negotiations
        <OffersAttention waiting={waiting} />
      </SectionLabel>
      <Statement as={as} size="s">
        Offers
      </Statement>
      {/* On a phone the line goes, so the first offer lands high. */}
      <p className="hidden text-body text-ink-3 sm:block">Answer what&apos;s come in, track what you&apos;ve sent, open any thread.</p>
    </header>
  );
}
