import { PartCard, PartGrid } from "@/components/commerce";
import { TextLink, TileHead } from "@/components/ui";
import { hydrateListingCards } from "@/lib/marketplace/query";
import { reportError } from "@/lib/monitoring";
import { timedCopy } from "@/lib/photo-copies";
import { createAdminClient } from "@/lib/supabase/admin";

import { backdropKeepable } from "./backdrop-photos";

/** Four parts: two rows of two beside the form. */
const SHOWN = 4;

/**
 * The newest parts for sale, beside the sign-in pages' form (7.2), as on
 * the front door. The same for every visitor, and layouts re-render on
 * every form submit, so one copy is kept in this process for a minute
 * (`timedCopy`: it holds signed photo links, which run out by themselves;
 * src/lib/photo-copies.ts says why not Next's cache). A read while the
 * signer had no answer is shown to that visitor and not kept.
 */
const readForSale = timedCopy(
  async () => {
    const supabase = createAdminClient({ signPhotos: true });
    const { data, error } = await supabase
      .from("listings")
      // rows-bounded: .limit(SHOWN)
      .select("id, title, price_cents, shipping_cents, condition, location, part_number, seller_id, source_car_id")
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(SHOWN);
    if (error) throw error;
    const cards = data?.length ? await hydrateListingCards(supabase, data) : [];
    return cards.map((listing) => ({ kind: "listing" as const, listing }));
  },
  { maxAgeMs: 60_000, keep: backdropKeepable },
);

/** "For sale now": four real parts and a way to the rest. Nothing when
 *  there are none; a failed read says so, never an empty shop. */
export async function ForSaleNow() {
  let cards: Awaited<ReturnType<typeof readForSale>>;
  try {
    cards = await readForSale();
  } catch (error) {
    reportError("[auth] parts for sale failed", error);
    return (
      <>
        <TileHead as="h2" label="For sale now" />
        <p className="text-ink-3">
          Couldn&apos;t load the parts for sale. <TextLink href="/marketplace">Open the Marketplace →</TextLink>
        </p>
      </>
    );
  }
  if (!cards.length) return null;
  return (
    <>
      <TileHead as="h2" label="For sale now" end={<TextLink href="/marketplace">All parts →</TextLink>} />
      <PartGrid label="Parts for sale now">
        {cards.map(({ listing }, index) => (
          <PartCard key={listing.id} part={listing} eager={index < 2} isLoggedIn={false} viewerId={null} />
        ))}
      </PartGrid>
    </>
  );
}
