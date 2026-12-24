import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountRowList } from "@/components/commerce";
import { Alert, PageFrame, SuggestingSearchField } from "@/components/ui";
import { FollowButton } from "@/features/social/buttons";
import { readWall } from "@/lib/home/reads";
import { kindWords, parseWallState, wallEnd, wallHref, wallSentence } from "@/lib/home/rules";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";
import { carTitle } from "@/lib/vehicles/label";

import { EARLY_TAP_SCRIPT } from "./early-tap";
import { WallAnswer, WallBand, WallBar, WallParts, WallProvider, WallSentence } from "./wall";

export const metadata = { title: "Home - DRVN" };

type HomeParams = { whose?: string | string[]; cat?: string | string[]; sub?: string | string[] };

/**
 * Home is one wall of parts for sale (PRD H-15 to H-21). A sentence that
 * says what is showing, the band of whose parts, the category bar, then the
 * parts: yours first, newest first within each tier, read on as the member
 * scrolls, and an end that says that is everything. What is chosen is in
 * the address (`?whose=&cat=&sub=`), so the server draws it.
 */
export default async function HomePage({ searchParams }: { searchParams: Promise<HomeParams> }) {
  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");

  const params = await searchParams;
  const wall = await readWall(supabase, user.id, (cars) =>
    parseWallState(params, { carSlugs: cars.map((car) => car.slug), categories: CATEGORIES })
  );
  const { state } = wall;
  const kind = kindWords(state);
  const car = wall.plan.car;
  // Nothing only when everything was read: a tier that failed (`incomplete`)
  // may hold parts, so the wall never says there are none.
  const empty = wall.cards.length === 0 && wall.cursor === null && !wall.incomplete;
  const said = wallSentence({
    state,
    car: car ? carTitle(car) : null,
    // The bar's word for it, short where room is short (round 9).
    categoryLabel: kind.word,
    subLabel: kind.sub,
    // Trial (Neil, 24 Dec 2026): the sentence says whose and what kind,
    // without the number of parts. H-17 is not rewritten until he rules.
    count: null,
    empty: empty && !wall.plan.unmatched && !(state.whose === "following" && wall.followCount === 0),
    hasCars: wall.cars.length > 0,
  });

  return (
    <PageFrame>
      {/* Runs as it is read, long before the page's own script. The nonce is
          as the root layout has it: hidden from the DOM once it has run. */}
      <script nonce={(await headers()).get("x-nonce") ?? undefined} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: EARLY_TAP_SCRIPT }} />
      {/* On a phone Home has the search as a field of its own, the page's
          full width, under the top bar (N-2): the bar's search button stands
          down where a page draws its own. Wider, the bar's field is it. */}
      <form action="/marketplace" role="search" data-parts-search className="wallsearch">
        <SuggestingSearchField label="Search parts" placeholder="Search parts" endpoint="/api/search/suggest" />
      </form>
      <WallProvider state={state} cars={wall.cars} kinds={wall.kinds}>
        <header className="wallhead">
          <WallSentence
            said={
              state.whose === "following" && wall.followCount === 0
                ? [{ text: "You follow ", strong: true }, { text: "no one yet", strong: true }]
                : wall.plan.unmatched && car
                  ? [{ text: "No part can be matched to your " }, { text: carTitle(car), strong: true }]
                  : said
            }
          />
          {/* H-11: an offer, never a gate. */}
          {wall.cars.length === 0 && (
            <p className="wallhead__ask">
              What do you drive? <Link href="/garage">Add your car</Link>
            </p>
          )}
          <WallBand cars={wall.cars} />
        </header>

        <WallBar cars={wall.cars} />

        {/* At a tap, the parts Home already has for the new wall, until the server answers. */}
        <WallAnswer>
        {wall.plan.unmatched && car ? (
          // A car that isn't listed: nothing is claimed for it.
          <Alert title="This car isn't in DRVN's list of cars.">
            {/* The Garage opens a car by its id. */}
            <Link href={`/garage?car=${encodeURIComponent(car.id)}`}>Fix it in the Garage</Link>
          </Alert>
        ) : state.whose === "following" && wall.followCount === 0 ? (
          // H-21: sellers to follow, owners of their own model first.
          wall.sellers.length > 0 ? (
            <section className="wallsellers" aria-labelledby="home-sellers">
              <h2 id="home-sellers" className="wallsellers__title">
                Sellers to follow
              </h2>
              <AccountRowList
                accounts={wall.sellers}
                action={(account) => (
                  <FollowButton targetType="profile" targetId={account.id} path="/home" initialFollowing={false} isLoggedIn />
                )}
              />
            </section>
          ) : (
            <p className="wallhead__ask">Follow a seller from their page and their new parts show here.</p>
          )
        ) : (
          <WallParts
            // Keyed by what the wall is too: a car removed or matched afresh
            // makes a new wall, drawn with nothing of the old (night review, 6).
            key={`${wallHref(state)}:${wall.identity}`}
            viewer={user.id}
            identity={wall.identity}
            initialCards={wall.cards}
            initialCursor={wall.cursor}
            initialIncomplete={wall.incomplete}
            end={wallEnd(state, { what: kind.sub ?? kind.label, car: car ? carTitle(car) : null })}
            carNamed={Boolean(car)}
          />
        )}
        </WallAnswer>
      </WallProvider>
    </PageFrame>
  );
}
