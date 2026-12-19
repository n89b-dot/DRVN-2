import type { ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { StatusChip } from "@/components/commerce";
import {
  Alert,
  Block,
  Breadcrumb,
  ButtonLink,
  DangerPanel,
  Foot,
  FormPage,
  Note,
  ObjectRow,
  PageHead,
  PageSub,
  RowList,
  TextLink,
} from "@/components/ui";
import { dayIn } from "@/lib/format";
import { readerTimeZone } from "@/lib/viewer-timezone-server";
import { formatPrice } from "@/lib/payments/fee";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";
import { requiredRead } from "@/lib/supabase/required-read";
import { getVehicleMakes } from "@/lib/vehicles/vpic";
import {
  fulfillmentProfileReady,
  loadFulfillmentProfile,
} from "@/features/commerce/fulfillment";
import { integratedShippingEnabled } from "@/lib/shipping/provider";
import type { ChecklistAnswer } from "@/lib/marketplace/grading";

import { agentStepOpen } from "@/lib/agent/beta";
import { loadAgentMode } from "@/lib/agent/member-mode";
import { agentModeAllowsMandates, agentModeRefusal } from "@/lib/agent/mode";
import { DeleteListing } from "../../delete-listing";
import { EditListingForm } from "./edit-listing-form";
import { soldFacts, soldHeadDate } from "./sold-facts";
import { listingState } from "../../listing-view";
import { reportError } from "@/lib/monitoring";
import { statusNow } from "@/lib/checkout-hold";
import { carTitle } from "@/lib/vehicles/label";

/** The orders that count as the part's sale, as My listings reads them. */
const BOUGHT = ["paid", "shipped", "delivered", "completed", "disputed", "refunded"];

export const metadata = { title: "Edit listing - DRVN" };

export default async function EditListingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  /** `suggest`: a price-drop suggestion from the agent (A5), in cents, filled in unsaved. */
  searchParams: Promise<{ saved?: string; agent?: string; suggest?: string }>;
}) {
  const { id } = await params;
  const { saved, agent: agentParam, suggest } = await searchParams;

  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");

  const { data: row, error } = await supabase
    .from("listings")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    reportError("[listings/edit] failed to load listing", { id, error });
    throw new Error("Could not load this listing");
  }
  if (!row || row.seller_id !== user.id) notFound();
  // A checkout past its time holds nothing: the form opens, and a save gives
  // the part back first (freeLapsedHold).
  const listing = { ...row, status: statusNow(row) };

  const timeZone = await readerTimeZone();
  const state = listingState({ status: listing.status, topOffer: null });
  const head = (said: ReactNode) => (
    <>
      <Breadcrumb label="Back to My listings" crumbs={[{ href: "/listings", label: "My listings" }]} here="edit" />
      <PageHead task title={listing.title}>
        {/* One line of text that wraps as text: the state, then what it
            means running on from the word ("Live on the market · off …"). */}
        <PageSub keep>
          <StatusChip tone={state.tone}>{state.words}</StatusChip>
          {said ? <> {said}</> : null}
        </PageSub>
      </PageHead>
    </>
  );
  const foot = <Foot left="DRVN — editing a listing" right={<Link href="/listings">← My listings</Link>} />;

  // Sold, reserved or removed: nothing here can be changed. The part is shown
  // as a row with why, and the one or two ways on.
  if (listing.status === "sold" || listing.status === "reserved" || listing.status === "removed") {
    const [coverRes, saleRes] = await Promise.all([
      supabase.from("listing_images").select("url").eq("listing_id", id).order("position").limit(1).maybeSingle(),
      listing.status === "sold"
        ? supabase
            // rows-bounded: one listing's orders, one or two
            .from("order_items")
            .select("price_cents, orders!inner(id, created_at, status)")
            .eq("listing_id", id)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (saleRes.error) reportError("[listings/edit] sale failed to load", { id, error: saleRes.error });
    let sale: { orderId: string; at: string; cents: number } | null = null;
    for (const item of saleRes.data ?? []) {
      const order = Array.isArray(item.orders) ? item.orders[0] : item.orders;
      if (!order || !BOUGHT.includes(order.status)) continue;
      if (!sale || sale.at < order.created_at) sale = { orderId: order.id, at: order.created_at, cents: item.price_cents };
    }
    const sold = { read: !saleRes.error, sale, soldAt: listing.sold_at };
    const soldOn = listing.status === "sold" ? soldHeadDate(sold, timeZone) : null;
    const facts =
      listing.status === "sold"
        ? soldFacts(sold, timeZone)
        : listing.status === "reserved"
          ? "A buyer is paying for it now"
          : listing.removed_at
            ? `Taken down ${dayIn(listing.removed_at, timeZone)}`
            : "Taken down";
    const why =
      listing.status === "sold"
        ? "A sold listing can't be edited — its details are part of an order record. To sell another, list it again."
        : listing.status === "reserved"
          ? "A reserved listing can't be edited while a buyer is paying for it. If they don't, it frees itself in a few minutes."
          : "DRVN removed this listing under its rules, so it can't be edited or relisted. The notice says why.";
    return (
      <FormPage>
        {head(soldOn)}
        <Block as="section" aria-label="The part">
          <RowList>
          <ObjectRow
            media={{ src: coverRes.data?.url ?? undefined, alt: listing.title }}
            title={
              <span className="flex items-start justify-between gap-4">
                <span className="line-clamp-2">{listing.title}</span>
                <span className="shrink-0 tabular-nums">{formatPrice(listing.price_cents)}</span>
              </span>
            }
            meta={facts}
          />
          </RowList>
          <Note className="mt-4 border-t border-[color:var(--rule-soft)] pt-4">{why}</Note>
          {listing.status === "sold" ? (
            <span className="mt-4 flex flex-wrap gap-2">
              <ButtonLink variant="live" href="/sell">
                List another part
              </ButtonLink>
              {sale && <ButtonLink href={`/orders/${sale.orderId}`}>See the order</ButtonLink>}
            </span>
          ) : listing.status === "removed" ? (
            <span className="mt-4 flex flex-wrap gap-2">
              <ButtonLink href="/notifications">Read the notice</ButtonLink>
            </span>
          ) : null}
        </Block>
        {/* Reserved can end in minutes. An edit open in this tab stays where
            it is, out of sight, and comes back with the listing. */}
        {listing.status === "reserved" && <EditListingForm key="edit" form={null} />}
        {foot}
      </FormPage>
    );
  }

  // The seller agent's live limits here (A3a), owner-only, and AG-7's mode.
  const agentBeta = await agentStepOpen("seller");
  const agentMode = agentBeta ? await loadAgentMode(user.id) : "act";
  const agentRefusal = agentModeAllowsMandates(agentMode) ? null : agentModeRefusal(agentMode);
  // Read with the stamp the save sends back (review finding 5): the agent is
  // changed only if it is still as this form found it. An unreadable agent is
  // never taken to be off; the form says so and leaves it alone.
  const snapshot = agentBeta ? await supabase.rpc("listing_agent_snapshot", { p_listing: listing.id }) : null;
  if (snapshot?.error) reportError("[sell] listing agent unread", { listingId: listing.id, code: snapshot.error.code });
  const agentRead = snapshot && !snapshot.error
    ? (snapshot.data as unknown as {
        stamp: string;
        mandate: { target_cents: number | null; style: string; binding_acknowledged_at: string | null } | null;
      } | null)
    : null;
  const mandate = agentRead?.mandate ?? null;

  const [carsResult, imagesResult, fitmentsResult, altNumbersResult, floorResult, makes] =
    await Promise.all([
      supabase
        .from("cars")
        .select("id, make, model, year")
        .eq("owner_id", user.id)
        .order("created_at"),
      supabase
        .from("listing_images")
        // The whole row: with the photo's size where it was recorded (Tuner
        // 5.1), and still a working read on a database without those columns.
        .select("*")
        .eq("listing_id", id)
        .order("position"),
      supabase
        .from("listing_fitments")
        .select("make, model, year_start, year_end")
        .eq("listing_id", id)
        .order("created_at"),
      supabase
        .from("listing_part_numbers")
        .select("number")
        .eq("listing_id", id)
        .order("created_at"),
      // The minimum is private (20261017130000): only the seller's own
      // function returns it, never the listings row.
      supabase.rpc("my_listing_offer_floor", { p_listing: id }),
      getVehicleMakes(createAdminClient()),
    ]);
  // Any offer at all, live or past: then it is withdrawn, never deleted (N77).
  // Unknown is drawn as Withdraw too; the database decides either way.
  const offersRes = await supabase.from("offers").select("id", { count: "exact", head: true }).eq("listing_id", id);
  if (offersRes.error) reportError("[listings/edit] offers failed to count", { id, error: offersRes.error });
  const hasOffers = offersRes.error ? true : (offersRes.count ?? 0) > 0;

  // RR-11: the form saves photos, fitment and alternate numbers whole — a
  // failed read here must never reach it as an empty list.
  const cars = requiredRead(carsResult, "your cars");
  const images = requiredRead(imagesResult, "this listing's photos");
  const fitments = requiredRead(fitmentsResult, "this listing's fitment");
  const altNumbers = requiredRead(altNumbersResult, "this listing's part numbers");
  // The form saves the minimum it was given, so an unread one would be cleared.
  const offerFloorCents = requiredRead(floorResult, "this listing's offer minimum") ?? null;

  // Only a real drop that respects the seller's own minimum is filled in;
  // the save checks the minimum again either way.
  const suggestedCents = /^\d{1,9}$/.test(suggest ?? "") ? Number(suggest) : null;
  const suggestion =
    suggestedCents !== null && suggestedCents > 0 && suggestedCents < listing.price_cents && suggestedCents >= (offerFloorCents ?? 0)
      ? suggestedCents
      : null;
  const sourceCar = (cars ?? []).find((c) => c.id === listing.source_car_id);
  const said =
    listing.status === "active"
      ? `on the market${sourceCar ? ` · off your ${carTitle(sourceCar)}` : ""}`
      : listing.status === "draft"
        ? "not public"
        : listing.status === "paused"
          ? "hidden from the market"
          : "off the market";

  return (
    <FormPage>
      {head(
        <>
          {said}
          {listing.status !== "draft" && (
            <>
              {" · "}
              <TextLink href={`/listings/${listing.id}`} className="whitespace-nowrap">View listing →</TextLink>
            </>
          )}
        </>,
      )}

      {saved === "draft" && (
        <Alert tone="ok" ico="✓" title="Draft saved" className="mb-6">
          Nothing is public yet. Publish it when it&apos;s ready.
        </Alert>
      )}

      {suggestion !== null && (
        <Alert title={`Suggested price: ${formatPrice(suggestion)}`} className="mb-6">
          It&apos;s filled in below, down from {formatPrice(listing.price_cents)}. Nothing changes until you save, and you can set any price you like.
        </Alert>
      )}

      {agentParam === "check" && (
        <Alert title="Check your agent" className="mb-6">
          The listing saved, but we couldn&apos;t confirm your agent&apos;s settings. Check them under Price, and save again if they&apos;re not right.
        </Alert>
      )}

      {(agentParam === "mode" || agentParam === "closed") && (
        <Alert title="Your agent isn't on yet" className="mb-6">
          {agentParam === "mode"
            ? "The listing saved, but your agent was set to Off or Suggest in Settings. Set it to Act within my limits, then save again."
            : "The listing saved, but your agent wasn't available. Save again later to turn it on."}
        </Alert>
      )}

      {agentParam === "failed" && (
        <Alert title="Your agent isn't on yet" className="mb-6">
          The listing saved, but its agent limits didn&apos;t. Check the minimum and target under Price, then save again.
        </Alert>
      )}

      <EditListingForm
        key="edit"
        form={{
          agentBeta,
          agentRefusal,
          agentStamp: agentBeta ? agentRead?.stamp ?? null : undefined,
          listingAgent: mandate
            ? {
                targetCents: mandate.target_cents,
                style: mandate.style as "firm" | "balanced" | "flexible",
                acknowledged: Boolean(mandate.binding_acknowledged_at),
              }
            : null,
          cars: cars ?? [],
          makes: makes.map((m) => m.name),
          userId: user.id,
          drvnShipping: {
            enabled: integratedShippingEnabled(),
            profileReady: fulfillmentProfileReady(
              await loadFulfillmentProfile(user.id).catch(() => null),
            ),
          },
          suggestedPriceCents: suggestion,
          listing: {
            id: listing.id,
            title: listing.title,
            description: listing.description,
            category: listing.category,
            subcategory: listing.subcategory,
            brand: listing.brand,
            part_miles: listing.part_miles,
            part_miles_unit: listing.part_miles_unit,
            condition: listing.condition,
            grade: listing.grade,
            condition_checklist: listing.condition_checklist as Record<
              string,
              ChecklistAnswer
            > | null,
            part_number: listing.part_number,
            price_cents: listing.price_cents,
            shipping_cents: listing.shipping_cents ?? 0,
            shipping_mode: listing.shipping_mode ?? "flat",
            weight_oz: listing.weight_oz,
            length_in: listing.length_in,
            width_in: listing.width_in,
            height_in: listing.height_in,
            offer_floor_cents: offerFloorCents,
            show_offer_floor: listing.show_offer_floor,
            allows_collection: listing.allows_collection ?? false,
            location: listing.location,
            compatibility_notes: listing.compatibility_notes,
            source_car_id: listing.source_car_id,
            updated_at: listing.updated_at,
            status: listing.status,
            images: (images ?? []).map((i) => ({ url: i.url, alt: i.alt, width: i.width ?? null, height: i.height ?? null })),
            fitments: fitments ?? [],
            alt_part_numbers: (altNumbers ?? []).map((n) => n.number),
          },
        }}
      />

      {/* With offers it is withdrawn, never deleted (N77); a withdrawn one
          with offers has nothing left to take down. */}
      {!(hasOffers && listing.status === "archived") && (
        <DangerPanel
          className="mt-10"
          label={hasOffers ? "Take it down" : "Remove it"}
          action={<DeleteListing listingId={listing.id} hasOffers={hasOffers} draft={listing.status === "draft"} />}
        >
          {hasOffers
            ? "It has offers, so it can't be deleted. Withdrawing takes it off the market, ends its offers and tells each buyer; the history stays."
            : "Nobody has made an offer, so it can be deleted for good."}
        </DangerPanel>
      )}

      {foot}
    </FormPage>
  );
}
