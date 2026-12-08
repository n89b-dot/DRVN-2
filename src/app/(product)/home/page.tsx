import Link from "next/link";
import { redirect } from "next/navigation";

import { Rv } from "@/components/livesheet";
import { AccountRowList } from "@/components/commerce";
import { FilterGroup, FilterLink, Foot, ObjectRow, PageHead, SuggestingSearchField, TileHead } from "@/components/ui";
import { FollowButton } from "@/features/social/buttons";
import { loadHome } from "@/lib/home/reads";
import { carCountLabel, NEWEST_HREF } from "@/lib/home/rules";
import { categoryHref } from "@/lib/marketplace/state";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";
import { carTitle } from "@/lib/vehicles/label";

import { Greeting } from "./greeting";
import { HomeMoreParts } from "./more-parts";
import { HomePartsGrid } from "./parts-grid";

export const metadata = { title: "Home - DRVN" };

/**
 * Home is a page of parts for sale (PRD 2026-12 §4.2, H-7 to H-14). No feed,
 * no tabs, no post box: four sections, each a grid of the Marketplace's own
 * card, in a fixed order decided by fixed rules over the member's cars, who
 * they follow and when parts were listed (`@/lib/home`). A section with
 * nothing to show is not drawn; Newly listed pages on, so Home is never
 * empty while anything is for sale.
 */
export default async function HomePage() {
  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");

  const home = await loadHome(supabase, user.id);
  const firstName = home.name?.split(" ")[0];
  const hasSide = home.cars.length > 0 || home.sellers.length > 0;
  // The first photo on the page loads eagerly, whichever section holds it.
  const eagerIn = home.blocks.length ? "cars" : home.followed?.cards.length ? "followed" : home.makes?.cards.length ? "makes" : "newest";

  return (
    <div className="wrap">
      {/* N-2: below 980px the top bar has no search field, so search is the
          first thing on Home there. A plain GET form: Enter opens the
          Marketplace on those words. Hidden from 980px, where the bar has it. */}
      <form action="/marketplace" role="search" className="homesearch">
        <SuggestingSearchField label="Search parts" placeholder="Search parts" endpoint="/api/search/suggest" />
      </form>

      <PageHead
        className="pagehead--task pagehead--home"
        reveal
        title={
          <>
            <Greeting />
            {firstName ? `, ${firstName}` : ""}.
          </>
        }
      />

      {/* Two columns from 1024px: the sections, and a side column (H-12).
          Below that the two wrappers dissolve (`display: contents`) and
          `order` stacks one column: the sections, the categories, then the
          side column's blocks full width (H-5). Parts come first on a phone
          (H-7); Newly listed grows by a button, not by itself, so what is
          under it can always be reached. */}
      <div className={hasSide ? "deck deck--main" : "deck deck--main deck--main--solo"}>
        {/* H-13: categories are one tap from Home. They wrap; nothing on Home
            scrolls sideways. */}
        <FilterGroup label="Shop by category" ariaLabel="Marketplace categories" className="homecats">
          {CATEGORIES.map((category) => (
            <FilterLink key={category.slug} href={categoryHref({}, category.slug)}>
              {category.label}
            </FilterLink>
          ))}
        </FilterGroup>

        <div className="deck--main__feeds">
          <div className="deck--main__feed deck--main__feed--lead homesecs">
            {/* H-11: an offer, never a gate. Newly listed is below it. */}
            {home.plan.askWhatYouDrive && (
              <p className="homesec__note">
                What do you drive? <Link href="/garage">Add your car</Link> and Home shows the parts listed for it.
              </p>
            )}

            {(home.blocks.length > 0 || home.forYourCarsLine) && (
              <section className="homesec" aria-labelledby={home.blocks.length ? "home-for-your-cars" : undefined}>
                {home.blocks.length > 0 && (
                  <div className="homesec__head">
                    <h2 id="home-for-your-cars">For your cars</h2>
                  </div>
                )}
                {home.blocks.map((block, index) => {
                  const title = carTitle(block.car);
                  return (
                    <div key={block.car.id} className="homesec__block">
                      <div className="homesec__head">
                        <h3>{title}</h3>
                        {/* D-10: the Marketplace can filter by one car. */}
                        <Link href={block.href} className="jumplink" aria-label={`See all parts for your ${title}`}>
                          See all
                        </Link>
                      </div>
                      <HomePartsGrid cards={block.cards} label={`Parts for your ${title}`} eagerFirst={eagerIn === "cars" && index === 0} />
                    </div>
                  );
                })}
                {/* H-10. With nothing listed for the member's cars this
                    line is all the section draws. No alert button (M-10). */}
                {home.forYourCarsLine && <p className="homesec__note">{home.forYourCarsLine}</p>}
              </section>
            )}

            {home.followed && (
              <section className="homesec" aria-labelledby="home-followed">
                <div className="homesec__head">
                  <h2 id="home-followed">From sellers you follow</h2>
                </div>
                {/* D-10: the Marketplace has no "who I follow" filter, so
                    this shows more in place and has no link. */}
                <HomeMoreParts
                  section="followed"
                  label="Parts from sellers you follow"
                  initialCards={home.followed.cards}
                  initialHasMore={home.followed.hasMore}
                  initialCursor={home.followed.cursor}
                  initialRun={home.followed.run}
                  seen={home.seen}
                  eagerFirst={eagerIn === "followed"}
                />
              </section>
            )}

            {home.makes && (
              <section className="homesec" aria-labelledby="home-makes">
                <div className="homesec__head">
                  <h2 id="home-makes">More for your makes</h2>
                  <span className="microlabel">{home.makes.names.join(" · ")}</span>
                </div>
                <HomeMoreParts
                  section="makes"
                  label="More parts for the makes of your cars"
                  initialCards={home.makes.cards}
                  initialHasMore={home.makes.hasMore}
                  initialCursor={home.makes.cursor}
                  seen={home.seen}
                  eagerFirst={eagerIn === "makes"}
                />
              </section>
            )}

            <section className="homesec" aria-labelledby="home-newest">
              <div className="homesec__head">
                <h2 id="home-newest">Newly listed</h2>
                {/* D-10: the Marketplace sorts by newest. */}
                <Link href={NEWEST_HREF} className="jumplink" aria-label="See all newly listed parts">
                  See all
                </Link>
              </div>
              {home.newest.cards.length > 0 || home.newest.hasMore ? (
                <HomeMoreParts
                  section="newest"
                  label="Newly listed parts"
                  initialCards={home.newest.cards}
                  initialHasMore={home.newest.hasMore}
                  initialCursor={home.newest.cursor}
                  seen={home.seen}
                  eagerFirst={eagerIn === "newest"}
                />
              ) : (
                <p className="homesec__note">
                  {home.seen.length > 0 ? "Every part for sale right now is above." : "Nothing is for sale right now. New parts show here as they are listed."}
                </p>
              )}
            </section>
          </div>
        </div>

        {hasSide && (
          <div className="deck--main__rail">
            {home.cars.length > 0 && (
              <aside className="deck--main__aside deck--main__aside--first" aria-label="Your cars">
                <Rv className="tile" stagger={0}>
                  <TileHead label="Your cars" />
                  <div className="rowlist mt-2">
                    {home.cars.map(({ car, href, count }) => (
                      <ObjectRow
                        key={car.id}
                        href={href}
                        media={{ src: car.cover_image_url ?? undefined, alt: "" }}
                        title={carTitle(car) || "Your car"}
                        meta={carCountLabel(count) ?? "See parts for it"}
                      />
                    ))}
                  </div>
                  <div className="mt-3">
                    <Link href="/garage?car=all" className="jumplink">
                      {home.carCount > home.cars.length ? `All ${home.carCount} cars in the garage` : "Manage the garage"}
                    </Link>
                  </div>
                </Rv>
              </aside>
            )}

            {home.sellers.length > 0 && (
              <aside className="deck--main__aside deck--main__aside--rest" aria-label="Sellers to follow">
                <Rv className="tile" stagger={1}>
                  <TileHead label="Sellers to follow" />
                  <div className="mt-2 peoplerows">
                    <AccountRowList
                      accounts={home.sellers}
                      action={(account) => (
                        <FollowButton targetType="profile" targetId={account.id} path="/home" initialFollowing={false} isLoggedIn />
                      )}
                    />
                  </div>
                </Rv>
              </aside>
            )}
          </div>
        )}
      </div>

      <Foot left="DRVN — home" right={<Link href="/marketplace">Shop every part in the Marketplace →</Link>} />
    </div>
  );
}
