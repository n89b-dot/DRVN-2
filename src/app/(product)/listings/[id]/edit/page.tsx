import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import {
  Alert,
  Block,
  ButtonLink,
  Deck,
  Foot,
  FormPage,
  Media,
  Note,
  PageHead,
  PageSub,
  SectionLabel,
  TextLink,
} from "@/components/ui";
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

import { SellForm } from "../../../sell/sell-form";
import { agentStepOpen } from "@/lib/agent/beta";
import { loadAgentMode } from "@/lib/agent/member-mode";
import { agentModeAllowsMandates, agentModeRefusal } from "@/lib/agent/mode";
import { DeleteListing } from "../../delete-listing";
import { ListingStatusActions } from "../../status-actions";
import { reportError } from "@/lib/monitoring";
import { carTitle } from "@/lib/vehicles/label";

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

  const { data: listing, error } = await supabase
    .from("listings")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    reportError("[listings/edit] failed to load listing", { id, error });
    throw new Error("Could not load this listing");
  }
  if (!listing || listing.seller_id !== user.id) notFound();

  // The seller agent's live limits here (A3a), owner-only, and AG-7's mode.
  const agentBeta = await agentStepOpen("seller");
  const agentMode = agentBeta ? await loadAgentMode(user.id) : "act";
  const agentRefusal = agentModeAllowsMandates(agentMode) ? null : agentModeRefusal(agentMode);
  const { data: mandate } = agentBeta
    ? await supabase
        .from("agent_mandates")
        .select("target_cents, style, binding_acknowledged_at")
        .eq("owner_id", user.id)
        .eq("listing_id", listing.id)
        .eq("scope", "seller")
        .in("status", ["active", "paused"])
        .maybeSingle()
    : { data: null };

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

  // RR-11: the form saves photos, fitment and alternate numbers whole — a
  // failed read here must never reach it as an empty list.
  const cars = requiredRead(carsResult, "your cars");
  const images = requiredRead(imagesResult, "this listing's photos");
  const fitments = requiredRead(fitmentsResult, "this listing's fitment");
  const altNumbers = requiredRead(altNumbersResult, "this listing's part numbers");
  // The form saves the minimum it was given, so an unread one would be cleared.
  const offerFloorCents = requiredRead(floorResult, "this listing's offer minimum") ?? null;

  const locked = ["sold", "reserved"].includes(listing.status);
  // Only a real drop that respects the seller's own minimum is filled in;
  // the save checks the minimum again either way.
  const suggestedCents = /^\d{1,9}$/.test(suggest ?? "") ? Number(suggest) : null;
  const suggestion =
    !locked && suggestedCents !== null && suggestedCents > 0 && suggestedCents < listing.price_cents && suggestedCents >= (offerFloorCents ?? 0)
      ? suggestedCents
      : null;
  const statusLabel: Record<string, string> = {
    draft: "Draft, not public",
    active: "Live",
    paused: "Paused",
    archived: "Archived",
    reserved: "Reserved",
    sold: "Sold",
  };
  const sourceCar = (cars ?? []).find((c) => c.id === listing.source_car_id);
  const cover = images?.[0]?.url;

  return (
    <FormPage>
      {/* A task head names the thing being edited — photo, title, price,
          where it came off — with a way back to the public page. */}
      <PageHead
        task
        eyebrow={`Editing · ${statusLabel[listing.status] ?? listing.status}`}
        title={listing.title}
      >
        <PageSub keep className="flex items-center gap-3">
          <Media
            src={cover}
            alt={listing.title}
            className="order__img"
            role="thumb"
          />
          <span>
            {formatPrice(listing.price_cents)}
            {sourceCar && <> · Off your {carTitle(sourceCar)}</>}
          </span>
        </PageSub>
        <div className="jumprow !mb-0 !mt-4">
          {listing.status !== "draft" && (
            <TextLink href={`/listings/${listing.id}`}>
              View listing →
            </TextLink>
          )}
          <TextLink href="/listings">
            All listings
          </TextLink>
          {/* "Publish it from here" has to be true: the ledger's own
              Publish / Relist control, for a listing that isn't live. */}
          {(listing.status === "draft" || listing.status === "paused" || listing.status === "archived") && (
            <ListingStatusActions id={listing.id} status={listing.status} />
          )}
        </div>
      </PageHead>

      {saved === "draft" && (
        <Alert tone="ok" ico="✓" title="Draft saved" className="mb-6">
          Nothing is public yet. Publish it from here or from your listings.
        </Alert>
      )}

      {suggestion !== null && (
        <Alert title={`Suggested price: ${formatPrice(suggestion)}`} className="mb-6">
          It&apos;s filled in below, down from {formatPrice(listing.price_cents)}. Nothing changes until you save, and you can set any price you like.
        </Alert>
      )}

      {agentParam === "failed" && (
        <Alert title="Your agent isn't on yet" className="mb-6">
          The listing saved, but its agent limits didn&apos;t. Check the minimum and target under Price, then save again.
        </Alert>
      )}

      {locked ? (
        <>
          <Alert title={`This part is ${listing.status}`}>
            A sold or reserved listing can&apos;t be edited — its details are part of an order
            record. List a replacement instead.
          </Alert>
          <ButtonLink variant="ghost" href="/sell" className="mt-4">
            List another part
          </ButtonLink>
        </>
      ) : (
        <SellForm
          agentBeta={agentBeta}
          agentRefusal={agentRefusal}
          listingAgent={
            mandate
              ? {
                  targetCents: mandate.target_cents,
                  style: mandate.style as "firm" | "balanced" | "flexible",
                  acknowledged: Boolean(mandate.binding_acknowledged_at),
                }
              : null
          }
          cars={cars ?? []}
          makes={makes.map((m) => m.name)}
          userId={user.id}
          drvnShipping={{
            enabled: integratedShippingEnabled(),
            profileReady: fulfillmentProfileReady(
              await loadFulfillmentProfile(user.id).catch(() => null),
            ),
          }}
          listing={{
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
            price_cents: suggestion ?? listing.price_cents,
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
          }}
        />
      )}

      {/* A sold or reserved part is part of an order record: deleting it is
          refused, so it isn't offered (the ledger's rule). */}
      {!locked && (
      <Deck as="section" className="mt-10">
        <Block reveal>
          <SectionLabel variant="heading">Remove it entirely</SectionLabel>
          <Note>
            Deleting takes the listing off DRVN for good. Past orders keep their record, so
            receipts and reviews survive.
          </Note>
          <div className="mt-3">
            <DeleteListing listingId={listing.id} />
          </div>
        </Block>
      </Deck>
      )}

      <Foot
        left="DRVN — edits publish immediately"
        right={<Link href="/listings">← All your listings</Link>}
      />
    </FormPage>
  );
}
