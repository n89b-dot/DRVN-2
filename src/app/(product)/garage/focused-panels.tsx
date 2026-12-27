
import Link from "next/link";

import { statusNow } from "@/lib/checkout-hold";
import { ListingRow, PartCard, PartGrid } from "@/components/commerce";
import {
  Block,
  ButtonLink,
  Deck,
  Media,
  MEDIA_SIZES,
  ObjectRow,
  RowList,
  SectionLabel,
  TextLink,
  TileHead,
} from "@/components/ui";
import { carVehicle } from "@/lib/home/rules";
import { fetchListings, withViewerMarks } from "@/lib/marketplace/query";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { reportError } from "@/lib/monitoring";
import { offersForListings } from "@/lib/seller-page-reads";
import { topLiveOffer } from "@/features/listings/seller-rows";
import { createClient } from "@/lib/supabase/server";
import { requiredRead } from "@/lib/supabase/required-read";

import { workOrders, type GarageSheet } from "./garage-data";
import { GenerationPicker } from "./generation-picker";

type OverviewMod = {
  id: string;
  brand: string | null;
  product: string | null;
  raw_text: string | null;
  category: string | null;
  group_label?: string | null;
  image_url?: string | null;
  status?: string | null;
};

/** Parts for the car shown on Overview; the Marketplace has the rest. */
const PARTS_FOR_IT = 4;
/** Photos shown on Overview; Media has them all. */
const PHOTOS_SHOWN = 8;

/**
 * G-8's Overview, in two columns from 1024px. On the left, parts listed for
 * this car with the way to the rest (G-6), then its photos. On the right,
 * what is on it, what needs doing, and what the member has for sale off it.
 * Every block is a summary of a tab or a page and links to it; a block with
 * nothing to show says so in one line, because on your own car "nothing yet"
 * is a prompt.
 */
export async function GarageCarOverview({
  sheet,
  mods,
  viewerId,
}: {
  sheet: GarageSheet;
  mods: OverviewMod[];
  viewerId: string;
}) {
  const supabase = await createClient();
  const vehicle = carVehicle(sheet);
  const [listingsRead, partsForIt] = await Promise.all([
    supabase
      .from("listings")
      .select("id, title, price_cents, status, reserved_until")
      .eq("source_car_id", sheet.id)
      .in("status", ["active", "reserved"])
      .order("created_at", { ascending: false })
      .limit(4),
    // The Marketplace's own first page for the car, less the member's own
    // parts. An extra: a failure is reported and the block keeps its link.
    vehicle
      ? fetchListings(supabase, vehicle, viewerId).then(async (page) => {
          if (page.status !== "success") return null;
          const cards = page.results.filter((card) => card.seller_id !== viewerId).slice(0, PARTS_FOR_IT);
          return withViewerMarks(supabase, viewerId, cards, "garage");
        }, (error: unknown) => {
          reportError("[garage] parts for the car failed", error);
          return null;
        })
      : Promise.resolve(null),
  ]);
  // A failed read says so with Try again, never "Nothing listed off this
  // car" (round 9, finding 20).
  const listings = listingsRead.data?.map((l) => ({ ...l, status: statusNow(l) })) ?? null;
  const listingsUnread = Boolean(listingsRead.error);
  if (listingsUnread) reportError("[garage] this car's parts for sale failed to load", listingsRead.error);
  const listingIds = (listings ?? []).map((l) => l.id);
  const { data: listingImages } = listingIds.length
    ? await supabase.from("listing_images").select("listing_id, url, position").in("listing_id", listingIds).order("position")
    : { data: [] as { listing_id: string; url: string }[] };
  const listingCover = new Map<string, string>();
  for (const img of listingImages ?? [])
    if (!listingCover.has(img.listing_id)) listingCover.set(img.listing_id, img.url);
  // Which of them has an offer waiting, so the row says "Has offer" here as
  // it does on Selling and My listings (Neil, 26 December 2026). Four parts
  // at most. If the offers can't be read it is reported and the row says
  // Live: less, never something it can't vouch for.
  const liveIds = (listings ?? []).filter((l) => l.status === "active").map((l) => l.id);
  const offersRead = liveIds.length ? await offersForListings(supabase, liveIds) : { rows: [], error: null };
  if (offersRead.error) reportError("[garage] this car's offers failed to load", offersRead.error);
  const nowMs = new Date().getTime();
  const hasOffer = new Map<string, number>();
  for (const id of liveIds) {
    const top = topLiveOffer((offersRead.rows ?? []).filter((o) => o.listing_id === id), nowMs);
    if (top) hasOffer.set(id, top.counter_amount_cents ?? top.amount_cents);
  }

  const installed = mods.filter((m) => m.status !== "removed");
  const modsHavePhotos = installed.slice(0, 6).some((m) => m.image_url);
  // Next says only what the blocks beside it don't: Parts for sale already
  // says nothing is listed.
  const orders = workOrders(sheet).filter((o) => !o.href.startsWith("/sell"));
  const askGeneration = sheet.generationId == null && sheet.generationChoices.length > 1;
  const tab = (view: string) => `/garage?car=${sheet.id}&view=${view}`;

  return (
    <Deck layout="split" className="mt-8">
      <div className="grid content-start gap-8">
        <section>
          <TileHead
            label="Parts for this car"
            // With nothing to show, the line below has the one link to shop.
            end={vehicle && partsForIt?.length ? <TextLink href={sheet.partsHref}>Shop them →</TextLink> : undefined}
          />
          {!vehicle ? (
            // A car that isn't listed: nothing can be matched to it.
            <p className="text-body text-ink-3">
              It isn&apos;t in DRVN&apos;s list of cars, so no part is matched to it.{" "}
              <TextLink href={`/garage/${sheet.id}/edit`}>Check the car →</TextLink>
            </p>
          ) : partsForIt?.length ? (
            <PartGrid label="Parts for this car">
              {partsForIt.map((part) => (
                <PartCard key={part.id} part={part} isLoggedIn viewerId={viewerId} path="/garage" />
              ))}
            </PartGrid>
          ) : (
            <p className="text-body text-ink-3">
              {partsForIt ? "Nothing is listed for it yet." : "The parts for it couldn't be shown just now."}{" "}
              <TextLink href={sheet.partsHref}>Shop parts →</TextLink>
            </p>
          )}
        </section>

        {sheet.photoUrls.length > 0 && (
          <section>
            <TileHead label="Photos" end={<TextLink href={tab("media")}>Manage →</TextLink>} />
            <ul className="flex flex-wrap gap-2">
              {sheet.photoUrls.slice(0, PHOTOS_SHOWN).map((url) => (
                <li key={url} className="w-36">
                  <Link href={tab("media")} tabIndex={-1} aria-hidden="true" className="block">
                    <Media src={url} alt="" className="aspect-[4/3] w-full rounded-field" sizes={MEDIA_SIZES.thumb} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="grid content-start gap-8">
        <section>
          <TileHead label="Current mods" end={<TextLink href={tab("mods")}>{installed.length ? "Edit →" : "Add a mod →"}</TextLink>} />
          {installed.length ? (
            <Block>
              <RowList>
                {installed.slice(0, 6).map((mod) => (
                  <ObjectRow
                    key={mod.id}
                    href={tab("mods")}
                    /* Most typed lines have no picture. A column of blank
                       plates read as failed loads, so the plates only appear
                       when at least one line has a photo to put in one. */
                    media={modsHavePhotos ? { src: mod.image_url ?? undefined, alt: "" } : undefined}
                    title={[mod.brand, mod.product].filter(Boolean).join(" ") || mod.raw_text || "A part"}
                    meta={mod.group_label ?? mod.category ?? undefined}
                  />
                ))}
              </RowList>
              {installed.length > 6 && (
                <p className="mt-3">
                  <TextLink href={tab("mods")}>All {installed.length} mods →</TextLink>
                </p>
              )}
            </Block>
          ) : (
            <p className="text-body text-ink-3">The mod list is empty.</p>
          )}
        </section>

        {/* What needs doing, shown only when there is something the other
            blocks don't say. A changeover year asks which generation the car
            is first: fitment hangs on the answer. */}
        {(orders.length > 0 || askGeneration) && (
          <section>
            <TileHead label="Next" />
            {askGeneration && <GenerationPicker carId={sheet.id} choices={sheet.generationChoices} />}
            {orders.length > 0 && (
              <RowList className={askGeneration ? "mt-4" : undefined}>
                {orders.map((order) => (
                  <ObjectRow key={order.label} href={order.href} title={order.label} />
                ))}
              </RowList>
            )}
          </section>
        )}

        <section>
          <TileHead label="Parts for sale" end={listings?.length ? <TextLink href={tab("parts")}>View all →</TextLink> : undefined} />
          {listingsUnread ? (
            <p className="text-body text-ink-3">
              This car&apos;s parts for sale didn&apos;t load. <TextLink href={tab("overview")}>Try again</TextLink>
            </p>
          ) : listings?.length ? (
            <RowList>
              {listings.map((l) => (
                // The row Selling and My listings draw, read-only: the part,
                // its price and its state as one link, with nothing to manage.
                <ListingRow
                  key={l.id}
                  readOnly
                  row={{
                    id: l.id,
                    title: l.title,
                    priceCents: l.price_cents,
                    cover: listingCover.get(l.id) ?? null,
                    status: l.status,
                    // The read-only row draws only the state from this.
                    topOffer: hasOffer.has(l.id) ? { cents: hasOffer.get(l.id)!, buyer: "a buyer" } : null,
                  }}
                />
              ))}
            </RowList>
          ) : (
            <p className="text-body text-ink-3">
              Nothing listed off this car. <TextLink href={`/sell?car=${sheet.id}`}>List a part →</TextLink>
            </p>
          )}
          {sheet.salesCents > 0 && (
            <p className="mt-3 text-body text-ink-3">
              {formatPrice(sheet.salesCents)} in DRVN sales from parts off this car, after refunds and before fees.
            </p>
          )}
        </section>
      </div>
    </Deck>
  );
}

/**
 * G-5 — the Parts tab: what this car has for sale, what it has sold, and
 * what has come off it and is NOT listed.
 *
 * That third group is the point of the tab. A part sitting in a box is
 * invisible everywhere else in the product, and it is exactly the thing the
 * marketplace wants: already off the car, already documented, one tap from
 * being a listing.
 */
/** What a came-off part's listing is, when it isn't in a group of its own. */
const HIDDEN_LISTING_LINE: Partial<Record<string, string>> = {
  paused: "Listing paused",
  archived: "Listing withdrawn",
  removed: "Listing taken down",
};

export async function GarageCarParts({ sheet }: { sheet: GarageSheet }) {
  const supabase = await createClient();

  const [listingsResult, removedModsResult] = await Promise.all([
    // Every status, not just the four grouped below: a came-off part whose
    // listing was paused, withdrawn or taken down must still be found.
    supabase
      .from("listings")
      .select("id, title, price_cents, status, reserved_until")
      .eq("source_car_id", sheet.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("mod_items")
      .select("id, brand, product, raw_text, linked_listing_id")
      .eq("car_id", sheet.id)
      .eq("status", "removed")
      .order("removed_at", { ascending: false }),
  ]);
  // RR-11: an empty tab says "nothing came off and nothing is listed". A
  // failed read must never say that; it is a failed page with Try again.
  const listings = requiredRead(listingsResult, "this car's listings")?.map((l) => ({ ...l, status: statusNow(l) }));
  const removedMods = requiredRead(removedModsResult, "the parts that came off this car");

  // For sale = active + reserved: the same two states the garage counts as
  // live. A draft is not for sale, but it is not gone either — it gets its
  // own group, so a part saved as a draft from List it stays findable.
  const forSale = (listings ?? []).filter((l) => l.status === "active" || l.status === "reserved");
  const drafts = (listings ?? []).filter((l) => l.status === "draft");
  const sold = (listings ?? []).filter((l) => l.status === "sold");
  // Came off and not listed: no listing at all, or one that is not in any
  // group above (paused, withdrawn, taken down — or gone). Those rows open
  // their listing rather than starting another, as List it does (A-1).
  const grouped = new Set([...forSale, ...drafts, ...sold].map((l) => l.id));
  const statusOf = new Map((listings ?? []).map((l) => [l.id, l.status]));
  const unlisted = (removedMods ?? []).filter((m) => !m.linked_listing_id || !grouped.has(m.linked_listing_id));

  return (
    <div className="mt-8 grid gap-8">
      <section>
        <SectionLabel variant="heading">For sale</SectionLabel>
        <RowList className="mt-2">
          {forSale.length ? (
            forSale.map((l) => (
              <ObjectRow
                key={l.id}
                href={`/listings/${l.id}`}
                title={l.title}
                meta={
                  l.status === "reserved"
                    ? `${formatPrice(l.price_cents)} · Reserved`
                    : formatPrice(l.price_cents)
                }
              />
            ))
          ) : (
            <p className="text-body text-ink-3">Nothing listed off this car right now.</p>
          )}
        </RowList>
      </section>

      {drafts.length > 0 && (
        <section>
          <SectionLabel variant="heading">Drafts</SectionLabel>
          <RowList className="mt-2">
            {drafts.map((l) => (
              <ObjectRow
                key={l.id}
                title={l.title}
                meta={l.price_cents ? `Draft · ${formatPrice(l.price_cents)}` : "Draft · not listed yet"}
                actions={
                  <ButtonLink variant="quiet" href={`/listings/${l.id}/edit`} className="shrink-0">
                    Finish listing
                  </ButtonLink>
                }
              />
            ))}
          </RowList>
        </section>
      )}

      {sold.length > 0 && (
        <section>
          <SectionLabel variant="heading">Sold</SectionLabel>
          <RowList className="mt-2">
            {sold.map((l) => (
              <ObjectRow
                key={l.id}
                href={`/listings/${l.id}`}
                state="gone"
                title={l.title}
                meta={formatPrice(l.price_cents)}
              />
            ))}
          </RowList>
        </section>
      )}

      {unlisted.length > 0 && (
        <section>
          <SectionLabel variant="heading">Came off, not listed</SectionLabel>
          <RowList className="mt-2">
            {unlisted.map((mod) => {
              const linked = mod.linked_listing_id;
              const linkedStatus = linked ? statusOf.get(linked) : undefined;
              return (
                <ObjectRow
                  key={mod.id}
                  title={
                    [mod.brand, mod.product].filter(Boolean).join(" ") || mod.raw_text || "A part"
                  }
                  meta={linkedStatus ? HIDDEN_LISTING_LINE[linkedStatus] ?? null : null}
                  actions={
                    <ButtonLink
                      variant="quiet"
                      href={linked && linkedStatus ? `/listings/${linked}/edit` : `/sell?car=${sheet.id}&mod=${mod.id}`}
                      className="shrink-0"
                    >
                      {linked && linkedStatus ? "Open listing" : "List it"}
                    </ButtonLink>
                  }
                />
              );
            })}
          </RowList>
        </section>
      )}
    </div>
  );
}
