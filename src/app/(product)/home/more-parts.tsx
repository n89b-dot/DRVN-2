"use client";

import { useRef, useState, useTransition } from "react";

import { Button, type ListingCardData } from "@/components/ui";
import type { HomeSection } from "@/lib/home/reads";
import { arrangeBySeller, unseen, type SellerRun } from "@/lib/home/rules";

import { loadMoreHomeParts } from "./actions";
import { HomePartsGrid } from "./parts-grid";

/** A page can come back with nothing new on it (every part already on the
 *  page, or the member's own). The button then reads on, this many times. */
const EMPTY_PAGE_TRIES = 3;

/**
 * One of Home's sections that shows more in place (H-8, D-10): the parts the
 * server rendered, then a page more each time "Show more" is pressed.
 *
 * It only ever appends. A later page never holds a part the first screen
 * already shows (`seen`), and under From sellers you follow the run rule
 * (`run`, ./rules) carries on from where the server left it, so a part
 * already on the page does not move (B-1).
 */
export function HomeMoreParts({
  section,
  label,
  initialCards,
  initialHasMore,
  initialCursor,
  initialRun,
  seen,
  eagerFirst = false,
}: {
  section: HomeSection;
  label: string;
  initialCards: ListingCardData[];
  initialHasMore: boolean;
  initialCursor: string | null;
  /** From sellers you follow: the run rule's memory after the first page. */
  initialRun?: SellerRun<ListingCardData>;
  /** Every part on the first screen. */
  seen: string[];
  eagerFirst?: boolean;
}) {
  const [cards, setCards] = useState(initialCards);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  // What the next press reads from. Refs, so one press reads on from its own
  // last page without waiting for a render.
  const cursor = useRef(initialCursor);
  const run = useRef(initialRun);
  const shown = useRef(new Set([...seen, ...initialCards.map((card) => card.id), ...(initialRun?.held ?? []).map((card) => card.id)]));
  const inFlight = useRef(false);

  function showMore() {
    if (inFlight.current || !hasMore) return;
    inFlight.current = true;
    setFailed(false);
    startTransition(async () => {
      try {
        for (let tries = 0; tries < EMPTY_PAGE_TRIES; tries += 1) {
          const page = await loadMoreHomeParts(section, cursor.current);
          if (!page.ok) {
            setFailed(true);
            return;
          }
          const fresh = unseen(page.cards, shown.current);
          for (const card of fresh) shown.current.add(card.id);
          let placed = fresh;
          if (run.current) {
            const arranged = arrangeBySeller(run.current, fresh, { final: !page.hasMore });
            run.current = arranged.state;
            placed = arranged.placed;
          }
          cursor.current = page.cursor;
          setHasMore(page.hasMore);
          if (placed.length) {
            setCards((current) => [...current, ...placed]);
            return;
          }
          if (!page.hasMore) return;
        }
      } catch {
        setFailed(true);
      } finally {
        inFlight.current = false;
      }
    });
  }

  if (!cards.length && !hasMore) return null;

  return (
    <>
      {cards.length > 0 && <HomePartsGrid cards={cards} label={label} eagerFirst={eagerFirst} />}
      {hasMore && (
        <p className="homesec__more">
          <Button variant="ghost" onClick={showMore} loading={pending} pendingLabel="Loading…">
            Show more
          </Button>
        </p>
      )}
      {failed && (
        <p role="status" className="homesec__note">
          Couldn&apos;t load more parts. Try again.
        </p>
      )}
    </>
  );
}
