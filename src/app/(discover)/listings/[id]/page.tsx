import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense, cache } from "react";

import { PartCard, PartGrid } from "@/components/commerce";
import { LiveDim, Rv } from "@/components/livesheet";
import {
  Alert,
  Badge,
  Block,
  ButtonLink,
  Deck,
  EmptyState,
  FactText,
  Foot,
  Gallery,
  Media,
  Note,
  PageFrame,
  PageHead,
  ratingLine,
  SectionLabel,
  TextLink,
  TileHead,
  VehicleCard,
} from "@/components/ui";
import { DISPUTE_WINDOW_DAYS, SELLER_RESPONSE_DAYS } from "@/features/commerce/disputes";
import { MarketplaceViewEvent } from "@/features/marketplace/view-events";
import { ResumeLike, SaveButton } from "@/features/social/buttons";
import { parseAuthIntent } from "@/lib/auth-intent";
import { fetchGarageFitment, explainMatch, fitLine, matchEvidence, shownForCar } from "@/lib/marketplace/fitment";
import { checklistRows, gradeLabel, gradeMeaning } from "@/lib/marketplace/grading";
import { fetchWatchCounts, hydrateListingCards, withViewerMarks } from "@/lib/marketplace/query";
import { conditionLabel, formatPrice, getCategory } from "@/lib/marketplace/taxonomy";
import { paymentsAreLive } from "@/lib/payments/provider";
import { getPublicPageClient as createClient, getViewer } from "@/lib/supabase/page-context";
import { deliveryLabel } from "@/lib/marketplace/delivery";
import { classifyArrival } from "@/lib/marketplace/arrival";
import { listingHref, normalizeMarketplaceState, shoppingReturn } from "@/lib/marketplace/state";
import { listingShareDescription } from "@/lib/share-copy";
import { resolveVehicleFilter } from "@/lib/vehicles/catalog";

import { ReportButton } from "@/features/moderation/report-button";
import { MessageSellerButton } from "@/features/commerce/message-seller";
import { PurchaseActions } from "./purchase-actions";
import { AskAgentButton } from "@/features/agent/ask-agent-button";
import { agentStepOpen, agentTabOpen } from "@/lib/agent/beta";
import { loadAgentMode } from "@/lib/agent/member-mode";
import { agentModeAllowsChat, agentModeAllowsMandates, agentModeRefusal } from "@/lib/agent/mode";
import { QASection, type QAItem } from "./qa-section";
import { profileHref } from "@/lib/profile-href";
import { carTitle } from "@/lib/vehicles/label";

/** What a listing that can't be bought says about itself — the same words
 *  the cart uses, never the raw status value. */
const UNAVAILABLE_STATUS: Record<string, string> = {
  sold: "Sold",
  paused: "Paused by the seller",
  archived: "No longer listed",
  removed: "Taken down",
  draft: "Not published yet",
};

/** The listing row and its photos, read once per request and shared by the
 *  metadata and the page (each used to fetch its own). React's cache is per
 *  render, never shared between users. */
const loadListing = cache(async (id: string) => {
  const supabase = await createClient();
  return supabase.from("listings").select("*").eq("id", id).maybeSingle();
});
const loadListingImages = cache(async (id: string) => {
  const supabase = await createClient();
  return supabase.from("listing_images").select("*").eq("listing_id", id).order("position");
});
/** The car the part came off, read under the visitor's row security: a
 *  private or suspended member's car comes back empty. Shared by the share
 *  text and the page. */
const loadSourceCar = cache(async (carId: string) => {
  const supabase = await createClient();
  return supabase
    .from("cars")
    .select("id, slug, make, model, year, is_public, cover_image_url")
    .eq("id", carId)
    .maybeSingle();
});

/**
 * Per-listing metadata. A part listing is the unit people paste into group
 * chats, and every one of them previously unfurled as the site-wide tagline
 * with no picture. The picture is the generated card next door
 * (opengraph-image.tsx), not the cover photo's own signed link.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { data: listing } = await loadListing(id);

  if (!listing) return { title: "Listing not found - DRVN" };
  const { data: sourceCar } = listing.source_car_id ? await loadSourceCar(listing.source_car_id) : { data: null };

  const price = formatPrice(listing.price_cents);
  const sold = listing.status === "sold";
  const description = listingShareDescription(listing, sourceCar);

  return {
    title: `${listing.title} — ${price}${sold ? " (sold)" : ""} - DRVN`,
    description,
    alternates: { canonical: `/listings/${id}` },
    // Drafts, paused and archived listings shouldn't be indexed.
    robots: ["active", "sold"].includes(listing.status)
      ? undefined
      : { index: false, follow: false },
    // No `images` here (work review #132): the share image is the generated
    // card at opengraph-image.tsx in this segment, whose address is ours and
    // does not run out. The cover photo's own link is signed and stops
    // working within two hours, so a pasted listing lost its picture.
    openGraph: {
      title: `${listing.title} — ${price}`,
      description,
      url: `/listings/${id}`,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${listing.title} — ${price}`,
      description,
    },
  };
}

export default async function ListingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  /** `?action=offer` — an intent carried back through sign-in/signup/OAuth. */
  searchParams: Promise<{ action?: string; from?: string }>;
}) {
  const { id } = await params;
  const { action, from } = await searchParams;
  const returnTo = shoppingReturn(from);
  const shoppingState = returnTo ? normalizeMarketplaceState(Object.fromEntries(new URL(returnTo, "https://drvn.invalid").searchParams)) : {};
  const detailPath = listingHref(id, returnTo ?? undefined);
  const resumeAction = parseAuthIntent(action);
  const supabase = await createClient();
  // The viewer is a local token check (no network), so it can be known
  // before the first round and let viewer-only reads join it.
  const user = await getViewer();
  // AG-7: the viewer's own agent mode, for the agent entry points below.
  const agentMode = user && (await agentTabOpen()) ? await loadAgentMode(user.id) : "act";

  // Round 1: everything that needs only the listing id or the viewer.
  const [{ data: listing }, { data: images }, selectedVehicle] =
    await Promise.all([
      loadListing(id),
      loadListingImages(id),
      shoppingState.vehicle ? resolveVehicleFilter(shoppingState.vehicle) : Promise.resolve(null),
    ]);
  if (!listing) notFound();
  const isOwn = user?.id === listing.seller_id;

  // Round 2: everything that needs listing.seller_id / listing.source_car_id
  // (known the moment the listing row lands) or the viewer. No dependency on
  // each other, so they fire together.
  const [
    { data: myOfferRow },
    { data: seller },
    { data: sourceCar },
    moreFromSellerCards,
    { data: sourceModLine },
    watchCounts,
    { data: sellerRating },
    { data: fitments },
    { data: questions },
    { data: save },
    garageFitment,
    { data: soldCount },
    { count: openOfferCount },
    { data: publicOfferFloor },
  ] = await Promise.all([
    // The viewer's own live offer, so the page points at it instead of
    // inviting a second one the server would refuse.
    user && !isOwn
      ? supabase
          .from("offers")
          .select("id, amount_cents, counter_amount_cents")
          .eq("listing_id", listing.id)
          .eq("buyer_id", user.id)
          .in("status", ["open", "countered"])
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("profiles")
      .select("username, display_name, location, avatar_url")
      .eq("id", listing.seller_id)
      .single(),
    listing.source_car_id ? loadSourceCar(listing.source_car_id) : Promise.resolve({ data: null }),
    supabase
      .from("listings")
      .select("id, title, price_cents, shipping_cents, shipping_mode, allows_collection, condition, location, part_number, brand, part_miles, part_miles_unit, seller_id, source_car_id, status")
      .eq("seller_id", listing.seller_id)
      .eq("status", "active")
      .neq("id", id)
      .limit(4)
      // The seller rail's cards need these rows; hydrating them as soon as
      // they land overlaps the rest of this round instead of following it.
      // Same card shape as the search grid — the rails previously selected a
      // thinner row and rendered a visibly different card on the same page.
      .then(({ data }) => hydrateListingCards(supabase, data ?? []))
      .then((cards) => withViewerMarks(supabase, user?.id, cards, "part page")),
    // Provenance: the build line this listing was released off, if any —
    // names the line rather than just linking to the whole car sheet.
    // Deliberately unfiltered by status: the part being sold here is usually
    // one that came OFF the car, so filtering to installed would blank the
    // provenance line on exactly the listings that have the best provenance.
    listing.source_car_id
      ? supabase
          .from("mod_items")
          .select("brand, product, raw_text")
          .eq("linked_listing_id", id)
          .eq("car_id", listing.source_car_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    fetchWatchCounts(supabase, [id]),
    // Seller rating + Q&A
    // Every review, averaged by the database (N30: the rows stopped at 1,000).
    supabase.rpc("seller_review_summaries", { p_sellers: [listing.seller_id] }).maybeSingle(),
    supabase
      .from("listing_fitments")
      .select("make, model, year_start, year_end")
      .eq("listing_id", id)
      .order("created_at"),
    supabase
      .from("listing_questions")
      .select("id, parent_id, body, created_at, author_id, author:profiles!listing_questions_author_id_fkey(display_name, username)")
      .eq("listing_id", id)
      .order("created_at"),
    user
      ? supabase
          .from("saves")
          .select("target_id")
          .eq("user_id", user.id)
          .eq("target_type", "listing")
          .eq("target_id", id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // Fitment against the viewer's garage. Asked whenever someone is signed
    // in (rather than after the fitment rows arrive) so it rides this round.
    user
      ? fetchGarageFitment(supabase, user.id)
      : Promise.resolve({ cars: [], index: new Map<string, string>() }),
    // Track record for the seller line: sales buyers actually paid for
    // (N71). Counting the seller's listings marked sold counted their own
    // "Mark sold" clicks, which anyone could make; profile_sales_count counts
    // paid orders, as the profile's trust line does.
    supabase.rpc("profile_sales_count", { p_profile: listing.seller_id }),
    // The owner panel's one open question: offers waiting on them.
    isOwn
      ? supabase
          .from("offers")
          .select("id", { count: "exact", head: true })
          .eq("listing_id", id)
          .in("status", ["open", "countered"])
      : Promise.resolve({ count: 0 }),
    // The minimum shows only when the seller chose to show it (O-3,
    // migration 20261018100000); the amount otherwise stays private.
    listing.show_offer_floor && listing.status === "active" && !isOwn
      ? supabase.rpc("listing_public_offer_floor", { p_listing: listing.id })
      : Promise.resolve({ data: null }),
  ]);

  const modLineName = sourceModLine
    ? [sourceModLine.brand, sourceModLine.product].filter(Boolean).join(" ") ||
      sourceModLine.raw_text ||
      null
    : null;
  // R2-09: a public count from listing_watch_counts. null = couldn't read it.
  const watchCount = watchCounts?.get(id) ?? null;

  const avgRating = sellerRating?.review_count ? Number(sellerRating.rating_avg).toFixed(1) : null;

  // Count the look, but never the seller's own — a seller refreshing their
  // listing must not inflate the number they price against. Fire-and-forget:
  // a failed counter bump must never break the page.
  // Members only: the function counts one look per member per hour and is
  // closed to signed-out callers, so asking for a visitor is a wasted request.
  // OS-R-arrival: the counted look also records the surface it came from
  // (a build, a profile, the marketplace…), read from the Referer.
  const requestHeaders = await headers();
  const arrival = classifyArrival(requestHeaders.get("referer"), requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"));
  if (user && user.id !== listing.seller_id) {
    // `.then` is what sends it: a Supabase query does nothing until it is
    // awaited, so the bare `void supabase.rpc(…)` here never counted a look.
    void supabase.rpc("record_listing_view", { p_listing: id, p_arrival: arrival }).then(() => undefined, () => undefined);
  }

  const isSaved = Boolean(save);

  const fitmentClaims = fitments ?? [];
  const selectedEvidence = selectedVehicle ? explainMatch({ make: selectedVehicle.make, model: selectedVehicle.model, year: shoppingState.vyear ? Number(shoppingState.vyear) : null }, fitmentClaims, sourceCar) : null;
  const garageEvidence = garageFitment.cars.map(car => ({ car, evidence: explainMatch(car, fitmentClaims, sourceCar) }));
  const bestGarage = garageEvidence.find(entry => shownForCar(entry.evidence)) ?? garageEvidence.find(entry => entry.evidence.kind === "year_needed");
  const evidence = selectedEvidence ?? bestGarage?.evidence ?? explainMatch(null, fitmentClaims, sourceCar);
  // The bold line says fit in the card's words (FT-1), about the car it was
  // worked out for. With no evidence there is no claim, only the advice.
  const fitCar = selectedVehicle
    ? { make: selectedVehicle.make, model: selectedVehicle.model, year: shoppingState.vyear ? Number(shoppingState.vyear) : null }
    : bestGarage?.car ?? null;
  const fit = fitCar ? fitLine({ kind: evidence.kind, car: fitCar }) : null;
  const fitDetail = fit ? evidence.detail : matchEvidence("unknown").detail;

  const checklist = checklistRows(listing.category, listing.subcategory, listing.condition_checklist);
  const yearsLabel = (f: { year_start: number | null; year_end: number | null }) =>
    f.year_start || f.year_end
      ? ` ${f.year_start ?? "…"}–${f.year_end ?? "…"}`
      : "";

  const qaName = (a: { display_name: string | null; username: string | null } | null) =>
    a?.display_name ?? (a?.username ? `@${a.username}` : "User");
  const qaItems: QAItem[] = (questions ?? []).map((q) => ({
    id: q.id,
    parent_id: q.parent_id,
    body: q.body,
    created_at: q.created_at,
    authorName: qaName(q.author),
    isSeller: q.author_id === listing.seller_id,
  }));

  const category = getCategory(listing.category);
  const sellerName = seller?.display_name ?? (seller?.username ? `@${seller.username}` : "Seller on DRVN");
  const sellerInitials = (seller?.display_name ?? seller?.username ?? "?")
    .split(" ")
    .map((w: string) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const sold = Number(soldCount ?? 0);
  const sellerRecord = [
    avgRating ? ratingLine(avgRating, sellerRating?.review_count ?? 0) : null,
    sold > 0 ? `${sold} sold on DRVN` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const gallery = images ?? [];

  return (
    <PageFrame>
      <MarketplaceViewEvent viewKey={`listing:${listing.id}`} entry={{ kind: "listing", arrival }} />
      {returnTo && <nav aria-label="Return to results" className="marketplace-breadcrumb"><Link href={returnTo}>← Back to results</Link></nav>}
      {/* An item title, not a display head: ~28–32px, so the gallery starts
          right under it instead of under two lines of 52px type. */}
      <PageHead reveal className="pagehead--item"
        eyebrow={
          <>
            <Link href="/marketplace" className="hover:text-live">
              Marketplace
            </Link>
            {category && (
              <>
                {" / "}
                <Link href={`/marketplace/${category.slug}`} className="hover:text-live">
                  {category.label}
                </Link>
              </>
            )}
            {listing.part_number && ` · part no. ${listing.part_number}`}
          </>
        }
        title={listing.title}
      />

      {/* DOM order is the mobile reading order — media, then price/purchase,
          then the long-form facts, then secondary tiles. Desktop re-places the
          same four blocks into the familiar two-column sheet via `.pdp` grid
          areas, so no block is duplicated and tab order stays sensible. */}
      <div className="pdp">
        {/* Media */}
        <div className="pdp__media min-w-0">
          {gallery.length > 0 ? (
            <Rv>
              <Gallery
                images={gallery.map((image) => ({ url: image.url, alt: image.alt }))}
                label={listing.title}
              />
            </Rv>
          ) : (
            <EmptyState icon="image" title="No photos yet" hero>
              The seller hasn&apos;t photographed this part yet. Ask them below.
            </EmptyState>
          )}
        </div>

        {/* Purchase rail: asking plate + fitment-vs-garage. On mobile this sits
            directly under the gallery so price and actions come before the
            long description; on desktop it is the right column. */}
        <div className="pdp__rail flex min-w-0 flex-col gap-4 self-start" data-testid="listing-rail">
          <Block stagger={1}>
            {listing.status === "reserved" ? (
              <div className="mb-3">
                <Badge tone="spent">Reserved</Badge>
                <p className="mt-1 text-label text-dim">
                  {isOwn
                    ? "A buyer is paying for this. It goes back on sale if the payment doesn't complete."
                    : "Someone is buying this right now. If the sale doesn't go through, it goes back on sale."}
                </p>
              </div>
            ) : listing.status !== "active" ? (
              <p className="mb-3">
                <Badge tone="spent">
                  {UNAVAILABLE_STATUS[listing.status] ?? "No longer available"}
                </Badge>
              </p>
            ) : null}
            {isOwn && listing.status === "active" && (
              <p className="mb-3">
                <Badge tone="live">Your listing · Live</Badge>
              </p>
            )}
            {/* A like asked for from a card while signed out finishes here.
                Drawn whatever the address says, so it stays, with its
                message, when the like's save refreshes the page without
                `action=like`; it acts only when `resume` was true. */}
            {!isOwn && user && (
              <ResumeLike targetId={listing.id} path={detailPath} resume={resumeAction === "like"} isLoggedIn itemLabel={listing.title} />
            )}
            <div className="pdp__ask">
              <SectionLabel>Asking</SectionLabel>
              {/* Save is a bookmark beside the price, not a fourth full-width
                  button under Buy / Cart / Offer. */}
              {!isOwn && (
                <SaveButton
                  variant="icon"
                  itemLabel={listing.title}
                  targetType="listing"
                  targetId={listing.id}
                  path={detailPath}
                  resumeSave={resumeAction === "save"}
                  initialSaved={isSaved}
                  isLoggedIn={Boolean(user)}
                />
              )}
            </div>
            <FactText as="p" size="giant" className="mt-1" data-testid="asking-price">{formatPrice(listing.price_cents)}</FactText>
            {/* Shipping was charged at checkout but never shown here, so a
                buyer met the real total only after committing. */}
            <FactText as="p" className="mt-1">
              {deliveryLabel(listing)}
              {listing.shipping_mode === "flat" && listing.shipping_cents > 0 && <> · <b>{formatPrice(listing.price_cents + listing.shipping_cents)} item + shipping</b></>}
            </FactText>
            <p className="mt-1 text-label text-dim">Any applicable tax and your selected delivery are confirmed at checkout.</p>
            {/* The condition here; the place is on the seller line below. */}
            {listing.condition && <FactText as="p" className="mt-2 text-dim">{conditionLabel(listing.condition)}</FactText>}
            {publicOfferFloor != null && (
              <Note className="mt-2">Offers accepted from {formatPrice(publicOfferFloor)}.</Note>
            )}
            {isOwn ? (
              /* The owner's panel: what they came to their own listing to do.
                 Status changes (pause, archive) stay in My Listings, which
                 owns that workflow and its payout checks. */
              <div className="mt-5 grid gap-2">
                <ButtonLink href={`/listings/${listing.id}/edit`} variant="live" className="w-full">
                  Edit listing
                </ButtonLink>
                <ButtonLink href={`/offers?listing=${listing.id}`} variant="ghost" className="w-full">
                  {(openOfferCount ?? 0) > 0 ? `Offers (${openOfferCount})` : "Offers"}
                </ButtonLink>
                <TextLink href="/listings" className="mt-1 justify-self-start">
                  Pause or archive in My Listings
                </TextLink>
              </div>
            ) : (
              <PurchaseActions
                listingId={listing.id}
                isLoggedIn={Boolean(user)}
                isOwn={false}
                isActive={listing.status === "active"}
                paymentsLive={paymentsAreLive()}
                priceCents={listing.price_cents}
                shippingCents={listing.shipping_cents}
                offerFloorCents={publicOfferFloor ?? null}
                myOffer={
                  myOfferRow
                    ? { id: myOfferRow.id, amountCents: myOfferRow.amount_cents, counterCents: myOfferRow.counter_amount_cents }
                    : null
                }
                resumeAction={resumeAction}
                returnPath={detailPath}
                agentOffers={Boolean(user) && listing.shipping_mode !== "drvn" && (await agentStepOpen("buyer"))}
                agentRefusal={user && agentModeAllowsMandates(agentMode) ? null : agentModeRefusal(agentMode)}
              />
            )}
            {/* Ask about this listing (A3c): beside the page on desktop, /agent on a phone. */}
            {user && (await agentTabOpen()) && (await agentStepOpen("chat")) && (
              <div className="mt-2 grid">
                <AskAgentButton
                  about={{ kind: "listing", id: listing.id }}
                  className="w-full"
                  disabledReason={agentModeAllowsChat(agentMode) ? null : agentModeRefusal(agentMode)}
                />
              </div>
            )}

            {/* Who is selling, and the car it came off — the reason to buy
                here rather than anywhere else, so it sits with the price, not
                at the foot of the page. */}
            {seller && !isOwn && (
              <Link
                href={seller.username ? profileHref(seller.username, "parts") : "#"}
                className="pdp__seller"
              >
                <span className="monogram monogram--sm pdp__seller-face" aria-hidden="true">
                  {seller.avatar_url ? (
                    <Media src={seller.avatar_url} alt="" className="h-full w-full" role="avatar" />
                  ) : (
                    sellerInitials
                  )}
                </span>
                <span className="min-w-0">
                  <span className="pdp__seller-name">{sellerName}</span>
                  <span className="pdp__seller-meta">
                    {[listing.location ?? seller.location, sellerRecord || "Seller on DRVN"].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </Link>
            )}
            {/* R-directcontact: a buyer may ask the seller about this part;
                the conversation is theirs to continue in Messages. */}
            {seller && !isOwn && ["active", "sold"].includes(listing.status) && (
              <div className="mt-2">
                <MessageSellerButton
                  listingId={listing.id}
                  sellerName={sellerName}
                  isLoggedIn={Boolean(user)}
                  loginHref={`/login?next=${encodeURIComponent(`/listings/${listing.id}`)}`}
                />
              </div>
            )}
            {sourceCar?.is_public && (
              <div className="pdp__source">
                <SectionLabel variant="heading">
                  {modLineName ? `Came off this car — ${modLineName}` : "Came off this car"}
                </SectionLabel>
                <VehicleCard
                  vehicle={{
                    id: sourceCar.id,
                    slug: sourceCar.slug,
                    year: sourceCar.year,
                    make: sourceCar.make,
                    model: sourceCar.model,
                    cover_image_url: sourceCar.cover_image_url,
                  }}
                  // The build page offers "Back to the part" (and, through
                  // it, back to the results) only when told where it came from.
                  href={`/cars/${sourceCar.slug}?fromListing=${encodeURIComponent(id)}${returnTo ? `&from=${encodeURIComponent(returnTo)}` : ""}`}
                />
              </div>
            )}

            {/* The record, after the decision: watchers, part number, dispatch
                policy and the report path are evidence and process — on a
                short phone viewport none of them belongs between the price
                and Buy/Offer (SYS-09). */}
            <div className="mt-4 border-t border-[color:var(--rule-soft)] pt-3">
              {/* Watchers only when there are some: an empty metric with a
                  dash read as a value that failed to load. The owner sees
                  their numbers, zeros included — that is the answer. */}
              {((watchCount ?? 0) > 0 || isOwn) && (
                <LiveDim
                  label="Watching"
                  value={watchCount === null ? "Unavailable" : `${watchCount} watching`}
                  live={(watchCount ?? 0) > 0}
                  blank={!watchCount}
                />
              )}
              {isOwn && (
                <LiveDim label="Views" value={String(listing.view_count ?? 0)} blank={!listing.view_count} />
              )}
              {/* M-8's two named exceptions to "the item page is unchanged":
                  brand and miles join the record block, because they are what
                  a buyer checks a used part against. */}
              {listing.brand && <LiveDim label="Brand" value={listing.brand} />}
              {listing.part_miles !== null && listing.part_miles_unit && (
                <LiveDim
                  label="Miles on this part"
                  value={`${new Intl.NumberFormat("en").format(listing.part_miles)} ${listing.part_miles_unit}`}
                />
              )}
              {listing.part_number && (
                <LiveDim label="Part number" value={listing.part_number} />
              )}
              {listing.status === "active" && (
                <Note className="mt-2">
                  {isOwn
                    ? "Dispatch within 3 working days of a sale."
                    : "Sellers are expected to dispatch within 3 working days of a sale."}
                </Note>
              )}
              {!isOwn && (
                <div className="mt-3">
                  <ReportButton
                    subjectType="listing"
                    subjectId={listing.id}
                    subjectLabel={listing.title}
                    isLoggedIn={Boolean(user)}
                  />
                </div>
              )}
            </div>
          </Block>

          {/* Compatibility is a buyer's question — the seller's own garage
              matching their own part says nothing. */}
          {!isOwn && (
            <Block stagger={3}>
              <TileHead label="Compatibility" />
              {selectedVehicle && <FactText as="p" className="mt-2">Selected: {[shoppingState.vyear, selectedVehicle.label].filter(Boolean).join(" ")}</FactText>}
              {!selectedVehicle && bestGarage && <FactText as="p" className="mt-2">Your garage: {carTitle(bestGarage.car)}</FactText>}
              {fit ? <p className="mt-2"><strong>{fit.text}</strong></p> : null}
              <Note className="mt-1">{fitDetail}</Note>
              {!selectedVehicle && <TextLink href={returnTo ?? `/marketplace/${listing.category}`} className="mt-3 inline-block">Choose a vehicle in the marketplace</TextLink>}
            </Block>
          )}
        </div>

        {/* Content: long-form facts + Q&A */}
        <div className="pdp__content min-w-0" data-testid="listing-content">
          {listing.description && (
            <div className="mt-8">
              <SectionLabel variant="heading">Description</SectionLabel>
              <p className="mt-2 whitespace-pre-line text-body leading-relaxed">
                {listing.description}
              </p>
            </div>
          )}

          {/* The contract half of the listing (0024): grade + checklist,
              exactly what freezes onto the order at purchase. */}
          {(listing.grade || checklist.length > 0) && (
            <div className="mt-8">
              <SectionLabel variant="heading">Condition — seller-declared</SectionLabel>
              {listing.grade && (
                <p className="mt-2 text-body">
                  <Badge>{gradeLabel(listing.grade)}</Badge>{" "}
                  <span className="text-dim">{gradeMeaning(listing.grade)}</span>
                </p>
              )}
              {/* One accent maximum in this block: rows use monochrome marks
                  (✓ / — / ?) instead of a stack of tinted chips; the grade
                  chip above is the block's single color. */}
              {checklist.length > 0 && (
                <ul className="mt-3 flex flex-col gap-2">
                  {checklist.map((row) => (
                    <li key={row.key} className="flex items-baseline justify-between gap-3 text-label">
                      <span>{row.label}</span>
                      <span className="font-mono text-dim">
                        {row.answer === "yes" ? (
                          <>
                            <span aria-hidden="true">✓ </span>yes
                          </>
                        ) : row.answer === "no" ? (
                          <>
                            <span aria-hidden="true">— </span>no
                          </>
                        ) : (
                          "not sure"
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <Note className="mt-2">
                Declared by the seller at listing time and recorded on the order if you buy.
              </Note>
            </div>
          )}

          {(fitmentClaims.length > 0 || listing.compatibility_notes) && (
            <Alert
              ico="⚠"
              title="Fitment — seller-stated"
              className="mt-8"
              after={
                <>
              {fitmentClaims.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {fitmentClaims.map((f, i) => (
                    <Badge as="li" key={i} tone="muted">
                      {f.make} {f.model}
                      {yearsLabel(f)}
                    </Badge>
                  ))}
                </ul>
              )}
              {listing.compatibility_notes && (
                <p className="whitespace-pre-line">{listing.compatibility_notes}</p>
              )}
              <Note className="col-span-full mt-2">
                <b>Seller-stated.</b> Not verified by DRVN — always confirm fitment for your car.{" "}
                <TextLink href="/protection">
                  How protection works
                </TextLink>
              </Note>
                </>
              }
            />
          )}

          <QASection
            listingId={listing.id}
            items={qaItems}
            isLoggedIn={Boolean(user)}
            isSeller={isOwn}
          />
        </div>

        {/* Secondary: protection — trust context that shouldn't outrank the
            description on a phone. Buyers only: the seller's side of a
            dispute is explained where they list. */}
        {!isOwn && (
          <div className="pdp__more flex min-w-0 flex-col gap-4 self-start">
            {/* Buyer protection summary — the dispute rules live on /protection;
                this is the short version so a buyer sees the guarantee before
                they need it, not only after something goes wrong. */}
            <Block stagger={2}>
              <TileHead label="Buyer protection" />
              <p className="text-body mt-2">
                Covered: the item never arrives, arrives damaged, is significantly not as described,
                or is the wrong item.
              </p>
              <Note className="mt-2">
                Report a problem within {DISPUTE_WINDOW_DAYS} days of delivery and the seller has{" "}
                {SELLER_RESPONSE_DAYS} business days to respond before DRVN can step in.
              </Note>
              <TextLink href="/protection" className="mt-2 inline-flex">
                How protection &amp; disputes work
              </TextLink>
            </Block>
          </div>
        )}
      </div>

      {/* Streams in after the page — two more reads that nothing above waits on. */}
      <Suspense fallback={null}>
        <SimilarInCategory category={listing.category} excludeId={listing.id} excludeSeller={listing.seller_id} supabase={supabase} isLoggedIn={Boolean(user)} viewerId={user?.id ?? null} path={detailPath} />
      </Suspense>

      {moreFromSellerCards.length > 0 && (
        <Deck as="section">
          <TileHead label={<>{isOwn ? "Your other listings" : "More from this seller"}</>} />
          <PartGrid label={isOwn ? "Your other listings" : "More from this seller"}>
            {moreFromSellerCards.map((card) => (
              <PartCard key={card.id} part={card} isLoggedIn={Boolean(user)} viewerId={user?.id ?? null} path={detailPath} />
            ))}
          </PartGrid>
        </Deck>
      )}

      <Foot
        left="DRVN — used parts from modified cars"
        right={<Link href={returnTo ?? "/marketplace"}>{returnTo ? "← Back to results" : "← Back to the marketplace"}</Link>}
      />
    </PageFrame>
  );
}

async function SimilarInCategory({
  category,
  excludeId,
  excludeSeller,
  supabase,
  isLoggedIn,
  viewerId,
  path,
}: {
  category: string;
  excludeId: string;
  excludeSeller: string;
  supabase: Awaited<ReturnType<typeof createClient>>;
  isLoggedIn: boolean;
  viewerId: string | null;
  path: string;
}) {
  const { data: similar } = await supabase
    .from("listings")
    .select("id, title, price_cents, shipping_cents, shipping_mode, allows_collection, condition, location, part_number, brand, part_miles, part_miles_unit, seller_id, source_car_id, status")
    .eq("status", "active")
    .eq("category", category)
    .neq("id", excludeId)
    .neq("seller_id", excludeSeller)
    .order("created_at", { ascending: false })
    .limit(4);

  if (!similar?.length) return null;

  // Same card shape as the search grid (covers, watch, seller trust).
  const cards = await withViewerMarks(supabase, viewerId, await hydrateListingCards(supabase, similar), "part page");

  return (
    <Deck as="section">
      <TileHead label="Similar in this category" />
      <PartGrid label="Similar in this category">
        {cards.map((card) => (
          <PartCard key={card.id} part={card} isLoggedIn={isLoggedIn} viewerId={viewerId} path={path} />
        ))}
      </PartGrid>
    </Deck>
  );
}
