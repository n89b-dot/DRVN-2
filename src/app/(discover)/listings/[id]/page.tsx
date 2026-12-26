import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense, cache } from "react";

import { FitLine, PartCard, PartGrid } from "@/components/commerce";
import {
  Avatar,
  Badge,
  Block,
  Breadcrumb,
  ButtonLink,
  CategoryShape,
  Deck,
  FactGrid,
  Foot,
  Icon,
  Note,
  PageFrame,
  Panel,
  ratingLine,
  Readout,
  SectionLabel,
  Statement,
  TextLink,
  TileHead,
  VehicleCard,
  type Fact,
} from "@/components/ui";
import { DISPUTE_WINDOW_DAYS, SELLER_RESPONSE_DAYS } from "@/features/commerce/disputes";
import { MarketplaceViewEvent } from "@/features/marketplace/view-events";
import { carFocal } from "@/lib/cars/focal";
import { reportError } from "@/lib/monitoring";

import { ListingPhotos } from "./listing-photos";
import { LikeButton, SaveButton } from "@/features/social/buttons";
import { listingMarks } from "@/features/social/listing-marks";
import { parseAuthIntent } from "@/lib/auth-intent";
import { FINISH_CHECKOUT } from "@/lib/finish-checkout";
import { fetchGarageFitment, explainMatch, fitLine, shownForCar } from "@/lib/marketplace/fitment";
import { checklistRows, gradeLabel, gradeMeaning } from "@/lib/marketplace/grading";
import { fetchWatchCounts, hydrateListingCards, withViewerMarks } from "@/lib/marketplace/query";
import { conditionLabel, formatPrice, getCategory } from "@/lib/marketplace/taxonomy";
import { paymentsAreLive } from "@/lib/payments/provider";
import { getPublicPageClient as createClient, getViewer } from "@/lib/supabase/page-context";
import { deliveryLabel } from "@/lib/marketplace/delivery";
import { classifyArrival } from "@/lib/marketplace/arrival";
import { categoryHref, listingHref, normalizeMarketplaceState, shoppingReturn } from "@/lib/marketplace/state";
import { listingShareDescription } from "@/lib/share-copy";
import { resolveVehicleFilter } from "@/lib/vehicles/catalog";

import { ReportButton } from "@/features/moderation/report-button";
import { MessageSellerButton } from "@/features/commerce/message-seller";
import { PurchaseActions } from "./purchase-actions";
import { partBuyState } from "./buy-state";
import { sellersNotTakingPayment } from "@/lib/payments/connect";
import { loadOwnCheckoutHolds, type CheckoutHold } from "@/lib/checkout-data";
import { AskAgentButton } from "@/features/agent/ask-agent-button";
import { agentStepOpen, agentTabOpen } from "@/lib/agent/beta";
import { loadAgentMode } from "@/lib/agent/member-mode";
import { agentModeAllowsMandates, agentModeRefusal } from "@/lib/agent/mode";
import { showAskAgent } from "@/lib/agent/show-ask";
import { QASection, type QAItem } from "./qa-section";
import { profileHref } from "@/lib/profile-href";
import { statusNow } from "@/lib/checkout-hold";

/** What a listing that can't be bought says about itself — the same words
 *  the cart uses, never the raw status value. */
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
    .select("id, slug, make, model, year, is_public, cover_image_url, cover_focal_x, cover_focal_y")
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
  /** `?action=offer` (or save, like, message, ask, report) — an intent
   *  carried back through sign-in/signup/OAuth. */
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
  const [{ data: row, error: listingError }, { data: images, error: imagesError }, selectedVehicle] =
    await Promise.all([
      loadListing(id),
      loadListingImages(id),
      shoppingState.vehicle ? resolveVehicleFilter(shoppingState.vehicle) : Promise.resolve(null),
    ]);
  // A read that failed is not a part that doesn't exist: it goes to the
  // error page, which offers Retry, and only "no such part" is a 404.
  if (listingError) throw new Error("The part couldn't be read.");
  if (!row) notFound();
  const isOwn = user?.id === row.seller_id;
  // Walk-through issue 2: the viewer's own checkout may be what holds it.
  const ownHolds = row.status === "reserved" && !isOwn ? await loadOwnCheckoutHolds(user?.id ?? null) : new Map<string, CheckoutHold>();
  // Another checkout's hold past its time is over: the part is for sale, and
  // the checkout or offer that follows gives it back first.
  const listing = ownHolds.has(row.id) ? row : { ...row, status: statusNow(row) };
  // Photos that didn't load are said, with Try again, never as a part with
  // no photographs (round 9, finding 20).
  if (imagesError) reportError("[listing] photos failed to load", { id, imagesError });

  // Round 2: everything that needs listing.seller_id / listing.source_car_id
  // (known the moment the listing row lands) or the viewer. No dependency on
  // each other, so they fire together.
  const [
    { data: myOfferRow },
    { data: seller },
    { data: sourceCar },
    moreFromSellerCards,
    watchCounts,
    { data: sellerRating },
    { data: fitments },
    { data: questions },
    { data: save },
    { data: like },
    garageFitment,
    { data: soldCount },
    { count: openOfferCount },
    { data: publicOfferFloor },
  ] = await Promise.all([
    // The viewer's own live offer, so the page points at it instead of
    // inviting a second one the server would refuse. Live as the database
    // decides it (review finding 16): one past its expiry is over, even
    // before the sweep closes it.
    user && !isOwn
      ? supabase
          .rpc("live_listing_offers", { p_listing: listing.id })
          .select("id, amount_cents, counter_amount_cents")
          .eq("buyer_id", user.id)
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
    // The viewer's own like, so Like beside Save shows its state (M-12).
    user && !isOwn
      ? supabase
          .from("likes")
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
    // The owner panel's one open question: offers waiting on them, by the
    // same rule as the register's "Under offer" (review finding 16).
    isOwn
      ? supabase.rpc("live_listing_offers", { p_listing: id }, { count: "exact", head: true })
      : Promise.resolve({ count: 0 }),
    // The minimum shows only when the seller chose to show it (O-3,
    // migration 20261018100000); the amount otherwise stays private.
    listing.show_offer_floor && listing.status === "active" && !isOwn
      ? supabase.rpc("listing_public_offer_floor", { p_listing: listing.id })
      : Promise.resolve({ data: null }),
  ]);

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
  const isLiked = Boolean(like);
  // An archived or paused part, opened by someone who had a deal on it: no
  // new Like or Save, which the database refuses; one already made can go.
  const marks = listingMarks({ status: listing.status, liked: isLiked, saved: isSaved });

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
  const fit = fitCar && !isOwn ? fitLine({ kind: evidence.kind, car: fitCar }) : null;

  const checklist = checklistRows(listing.category, listing.subcategory, listing.condition_checklist);
  // What the seller listed, as the fit block's large words: "BMW M4 2021–2024".
  const fitmentWords = fitmentClaims.map((f) =>
    [f.make, f.model, f.year_start || f.year_end ? `${f.year_start ?? "…"}–${f.year_end ?? "…"}` : null].filter(Boolean).join(" "),
  );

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
  const sold = Number(soldCount ?? 0);
  const sellerRecord = [
    avgRating ? ratingLine(avgRating, sellerRating?.review_count ?? 0) : null,
    sold > 0 ? `${sold} sold on DRVN` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const gallery = images ?? [];
  const isActive = listing.status === "active";
  // Walk-through issues 1 and 2: whether this viewer can buy the part, and
  // what to say when they can't (the seller can't be paid yet; their own
  // checkout is holding it).
  const unpaidSellers = isActive && !isOwn ? await sellersNotTakingPayment([listing.seller_id]) : new Set<string>();
  const buyState = partBuyState({
    status: listing.status,
    isOwn,
    sellerCanTakePayment: !unpaidSellers.has(listing.seller_id),
    ownHoldHref: ownHolds.get(listing.id)?.href,
    ownHoldIsOffer: ownHolds.get(listing.id)?.kind === "offer",
  });
  const statusWords = buyState.badge;
  const watching = watchCount ?? 0;
  const facts: Fact[] = [
    { label: "Category", value: category?.label ?? null },
    { label: "Ships from", value: listing.location ?? seller?.location ?? null },
    { label: "Brand", value: listing.brand },
    {
      label: "Miles on this part",
      value:
        listing.part_miles !== null && listing.part_miles_unit
          ? `${new Intl.NumberFormat("en").format(listing.part_miles)} ${listing.part_miles_unit}`
          : null,
    },
    { label: "Part number", value: listing.part_number },
    // The watcher count only when there are some: a 0 reads as a fault.
    { label: "Watching", value: watching > 0 ? String(watching) : null },
    { label: "Views", value: isOwn ? String(listing.view_count ?? 0) : null },
  ];
  const fitLineNode = <FitLine fit={fit} />;
  const sourceVehicle = sourceCar?.is_public ? sourceCar : null;

  return (
    <PageFrame>
      <MarketplaceViewEvent viewKey={`listing:${listing.id}`} entry={{ kind: "listing", arrival }} />
      {returnTo ? (
        <Breadcrumb label="Return to results" back crumbs={[{ href: returnTo, label: "Back to results" }]} className="mb-4" />
      ) : (
        <Breadcrumb
          className="mb-4"
          crumbs={[
            { href: "/marketplace", label: "Marketplace" },
            ...(category
              ? [
                  {
                    href: `/marketplace/${category.slug}`,
                    label: (
                      <span className="inline-flex items-center gap-1">
                        <CategoryShape category={category.slug} className="h-4 w-4" />
                        {category.label}
                      </span>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}

      {/* DOM order is the phone's reading order: photos, then the title,
          price and seller, then the long facts. From 901px, where the
          phone's frame ends (PHONE_FRAME_MAX in nav-routes.ts), the photos and
          facts take the left column and the rail stays beside them. */}
      {/* In a Deck, so the sections below (Similar, More from this seller)
          start the page's section gap under it, as each Deck ends with. */}
      <Deck>
      <div className="grid grid-cols-1 gap-6 min-[901px]:grid-cols-[minmax(0,1fr)_clamp(320px,36vw,400px)] min-[901px]:gap-x-8 min-[1181px]:gap-x-12">
        <div className="min-w-0 min-[901px]:col-start-1 min-[901px]:row-start-1" data-testid="listing-gallery">
          <ListingPhotos
            unread={Boolean(imagesError)}
            images={gallery.map((image) => ({ url: image.url, alt: image.alt, width: image.width, height: image.height }))}
            title={listing.title}
            again={detailPath}
            partId={listing.id}
          />
        </div>

        <div
          className="flex min-w-0 flex-col gap-4 self-start min-[901px]:sticky min-[901px]:top-20 min-[901px]:col-start-2 min-[901px]:row-span-2 min-[901px]:row-start-1"
          data-testid="listing-rail"
        >
          <Statement as="h1" size="s">
            {listing.title}
          </Statement>

          {/* The car it came off, and the one line of fit, together. With
              no car to show, the line stands alone above the price. */}
          {sourceVehicle ? (
            <VehicleCard
              form="source"
              label="Came off this car"
              vehicle={{
                id: sourceVehicle.id,
                slug: sourceVehicle.slug,
                year: sourceVehicle.year,
                make: sourceVehicle.make,
                model: sourceVehicle.model,
                cover_image_url: sourceVehicle.cover_image_url,
                cover_focal: carFocal(sourceVehicle),
              }}
              meta={isOwn ? "Your car" : `${sellerName}'s car`}
              // The build page offers "Back to the part" (and, through
              // it, back to the results) only when told where it came from.
              href={`/cars/${sourceVehicle.slug}?fromListing=${encodeURIComponent(id)}${returnTo ? `&from=${encodeURIComponent(returnTo)}` : ""}`}
              after={fitLineNode}
            />
          ) : (
            fitLineNode
          )}

          <Block>
            {statusWords ? (
              <div className="mb-4">
                <Badge tone={buyState.tone}>{statusWords}</Badge>
                {buyState.note ? (
                  <Note plain className="mt-1">
                    {buyState.note}
                  </Note>
                ) : null}
                {buyState.finishHref ? (
                  <ButtonLink href={buyState.finishHref} variant="live" className="mt-3 w-full">
                    {FINISH_CHECKOUT}
                  </ButtonLink>
                ) : null}
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <p className="text-body-15 text-ink-3">Asking</p>
              {!isOwn && (marks.like || marks.save) && (
                <div className="flex gap-2">
                  {marks.like && <LikeButton
                    variant="round"
                    targetId={listing.id}
                    path={detailPath}
                    initialLiked={isLiked}
                    isLoggedIn={Boolean(user)}
                    itemLabel={listing.title}
                    resumeLike={resumeAction === "like"}
                  />}
                  {marks.save && <SaveButton
                    variant="round"
                    itemLabel={listing.title}
                    targetType="listing"
                    targetId={listing.id}
                    path={detailPath}
                    resumeSave={resumeAction === "save"}
                    initialSaved={isSaved}
                    isLoggedIn={Boolean(user)}
                  />}
                </div>
              )}
            </div>
            <div data-testid="asking-price" className="mt-1">
              <Readout cents={listing.price_cents} size="2xl" />
            </div>
            {/* Shipping before the buttons, so the total is known before
                anything is pressed. */}
            <p className="mt-1 text-small text-ink-2">
              {deliveryLabel(listing)}
              {listing.shipping_mode === "flat" && listing.shipping_cents > 0 && (
                <> · {formatPrice(listing.price_cents + listing.shipping_cents)} with shipping</>
              )}
            </p>
            {(listing.condition || listing.grade) && (
              <div className="mt-3 flex flex-wrap gap-2">
                {listing.condition && <Badge>{conditionLabel(listing.condition)}</Badge>}
                {listing.grade && <Badge>{gradeLabel(listing.grade)}</Badge>}
              </div>
            )}
            {publicOfferFloor != null && <Note plain className="mt-3">Offers accepted from {formatPrice(publicOfferFloor)}.</Note>}
            {isOwn ? (
              /* The owner's panel: what they came to their own listing to do.
                 Status changes (pause, archive) stay in My listings, which
                 owns that workflow and its payout checks. */
              <div className="mt-5 grid gap-2">
                <ButtonLink href={`/listings/${listing.id}/edit`} variant="live" className="w-full">
                  Edit listing
                </ButtonLink>
                <ButtonLink href={`/offers?listing=${listing.id}`} className="w-full">
                  Offers
                </ButtonLink>
                {/* The count beside the control, never on it (round 9, 23). */}
                {(openOfferCount ?? 0) > 0 ? (
                  <Note plain>{openOfferCount === 1 ? "One offer is open on this part." : `${openOfferCount} offers are open on this part.`}</Note>
                ) : null}
                <TextLink href="/listings" className="mt-1 justify-self-start">
                  Pause or archive in My listings
                </TextLink>
              </div>
            ) : (
              <PurchaseActions
                listingId={listing.id}
                isLoggedIn={Boolean(user)}
                isOwn={false}
                isActive={buyState.buyable}
                paymentsLive={paymentsAreLive()}
                priceCents={listing.price_cents}
                shippingCents={listing.shipping_cents}
                shippingMode={listing.shipping_mode}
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
            {(await showAskAgent(user?.id)) && (
              <div className="mt-2 grid">
                <AskAgentButton about={{ kind: "listing", id: listing.id }} className="w-full" />
              </div>
            )}
            {buyState.buyable && <Note plain className="mt-3">Any tax and your delivery choice are confirmed at checkout.</Note>}
          </Block>

          {/* Who is selling: their record, a way to ask, and the report path. */}
          {seller && !isOwn && (
            <Block>
              <Link
                href={seller.username ? profileHref(seller.username, "parts") : "#"}
                className="flex min-h-[var(--touch)] items-center gap-3"
              >
                <Avatar size="sm" src={seller.avatar_url} name={sellerName} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-semibold text-ink">{sellerName}</span>
                  {sellerRecord && <span className="block text-small text-ink-2">
                    {sellerRecord}
                  </span>}
                </span>
                <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-ink-3" />
              </Link>
              {/* R-directcontact: a buyer may ask the seller about this part;
                  the conversation is theirs to continue in Messages. */}
              {["active", "sold"].includes(listing.status) && (
                <div className="mt-4 grid">
                  <MessageSellerButton
                    listingId={listing.id}
                    sellerName={sellerName}
                    isLoggedIn={Boolean(user)}
                    path={detailPath}
                    resume={resumeAction === "message"}
                  />
                </div>
              )}
              {isActive && <Note plain className="mt-3">Sellers are expected to dispatch within 3 working days of a sale.</Note>}
              <div className="mt-3">
                <ReportButton subjectType="listing" subjectId={listing.id} subjectLabel={listing.title} isLoggedIn={Boolean(user)} path={detailPath} resume={resumeAction === "report"} />
              </div>
            </Block>
          )}
          {isOwn && isActive && <Note>Dispatch within 3 working days of a sale.</Note>}
        </div>

        <div
          className="flex min-w-0 flex-col gap-3 min-[901px]:col-start-1 min-[901px]:row-start-2"
          data-testid="listing-content"
        >
          {listing.description && (
            <section className="pb-4 pt-2">
              <TileHead as="h2" label="Description" />
              <p className="mt-2 max-w-[60ch] whitespace-pre-line text-body-17">{listing.description}</p>
            </section>
          )}

          <FactGrid label="About this part" facts={facts} />

          {/* Fit and buyer protection side by side from 901px, as a pair of
              blocks; stacked on a phone. */}
          <div className="grid gap-3 min-[901px]:grid-cols-2">
            {/* Fit, as the seller listed it: the page's one Panel. It says
                what was listed and never more (FT-3, FT-4). */}
            {fitmentWords.length > 0 || listing.compatibility_notes ? (
              <Panel aria-labelledby="part-fit-head">
                <SectionLabel as="p" id="part-fit-head">
                  Fitment
                </SectionLabel>
                {fitmentWords.length > 0 && (
                  <Statement as="p" size="s">
                    {fitmentWords.join(", ")}
                  </Statement>
                )}
                {listing.compatibility_notes && <p className="whitespace-pre-line text-body">{listing.compatibility_notes}</p>}
                <p className="text-small">Stated by the seller, not checked by DRVN.</p>
              </Panel>
            ) : (
              <Block>
                <TileHead label="Fitment" />
                <p className="mt-2 text-body">The seller hasn&apos;t listed which cars this fits.</p>
                {!isOwn && <Note plain className="mt-1">Ask them below before you buy.</Note>}
              </Block>
            )}

            {/* Buyer protection, short: the rules are on /protection. Buyers
                only: the seller's side of a dispute is explained where they list. */}
            {!isOwn && (
              <Block>
                <TileHead label="Buyer protection" />
                <p className="mt-2 text-body">
                  Covered: the item never arrives, arrives damaged, is significantly not as described, or is the wrong item.
                </p>
                <Note plain className="mt-2">
                  Report a problem within {DISPUTE_WINDOW_DAYS} days of delivery and the seller has {SELLER_RESPONSE_DAYS} business days to
                  respond before DRVN can step in.
                </Note>
                <TextLink href="/protection" press className="mt-2">
                  How protection and disputes work
                </TextLink>
              </Block>
            )}
          </div>

          {/* The contract half of the listing (0024): grade + checklist,
              exactly what freezes onto the order at purchase. */}
          {(listing.grade || checklist.length > 0) && (
            <Block>
              <TileHead label="Condition, as the seller declared it" />
              {listing.grade && (
                <p className="mt-2 text-body">
                  <span className="font-medium">{gradeLabel(listing.grade)}.</span>{" "}
                  <span className="text-ink-2">{gradeMeaning(listing.grade)}</span>
                </p>
              )}
              {checklist.length > 0 && (
                <ul className="mt-3 flex flex-col gap-2">
                  {checklist.map((row) => (
                    <li key={row.key} className="flex items-baseline justify-between gap-3 text-small">
                      <span>{row.label}</span>
                      <span className="text-ink-2">{row.answer === "yes" ? "Yes" : row.answer === "no" ? "No" : "Not sure"}</span>
                    </li>
                  ))}
                </ul>
              )}
              <Note plain className="mt-3">Declared by the seller when listing, and recorded on the order if you buy.</Note>
            </Block>
          )}

          <QASection listingId={listing.id} items={qaItems} isLoggedIn={Boolean(user)} isSeller={isOwn} path={detailPath} resumeAsk={resumeAction === "ask"} />
        </div>
      </div>
      </Deck>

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
      <TileHead
        label="Similar in this category"
        end={<TextLink href={categoryHref({}, category)}>All {getCategory(category)?.label ?? "parts"} →</TextLink>}
      />
      <PartGrid label="Similar in this category">
        {cards.map((card) => (
          <PartCard key={card.id} part={card} isLoggedIn={isLoggedIn} viewerId={viewerId} path={path} />
        ))}
      </PartGrid>
    </Deck>
  );
}
