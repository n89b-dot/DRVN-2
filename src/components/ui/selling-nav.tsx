import Link from "next/link";

import { cx } from "@/lib/format";

import { ChosenPiece } from "./chosen-piece";
import { FAMILY_HREFS, SELLING_FAMILY, type FamilyKey } from "./nav-routes";
import { ScrollActiveIntoView } from "./scroll-active";

/**
 * The Selling family's local register — Selling | My listings | Offers |
 * Orders | Payouts, one interaction apart from anywhere a seller operates
 * (brief §J). Marketplace surfaces no longer carry this strip: discovery
 * pages are for buying, and their local navigation is categories and filters.
 *
 * One grey segmented pill (`.familynav`), as Tuner draws tabs: the sheet
 * you're reading is black, and the black piece slides from the sheet you
 * came from.
 * It is the family's navigation where the rail isn't — at desktop widths the
 * rail lists the same five members and the plate stands down (CSS), and on
 * phones it scrolls with the page rather than pinning under the bar.
 * Server-rendered — the active member is passed in rather than read from the
 * pathname, so a detail route can name its own family member (an offer thread
 * is Offers) without shipping a client bundle to do it.
 *
 * No counts: a count on a control is not shown (PRD, 7.2); what waits on
 * the seller is said on the page it waits on, and on the rail.
 *
 * Signed-out visitors never see this: everything here is account management.
 */
export function SellingNav({ current, className = "" }: { current: FamilyKey; className?: string }) {
  return (
    <nav className={cx("familynav", className)} aria-label="Selling sections">
      <div className="familynav__rows">
        <ChosenPiece remember="selling-nav" />
        {SELLING_FAMILY.map((route) => {
          const key = FAMILY_HREFS[route.href];
          const here = key === current;
          return (
            <Link
              key={route.href}
              href={route.href}
              className={cx("familynav__item", here && "is-here")}
              aria-current={here ? "page" : undefined}
            >
              {route.label}
            </Link>
          );
        })}
        <ScrollActiveIntoView selector=".is-here" />
      </div>
    </nav>
  );
}
