import "server-only";

import type { ListingCardData } from "@/components/ui";
import { explainMatch, fitIsStated, matchEvidenceForCar, shownForCar, type FitmentClaim } from "@/lib/marketplace/fitment";
import { hydrateListingCards } from "@/lib/marketplace/query";
import { reportError } from "@/lib/monitoring";
import { createAdminClient } from "@/lib/supabase/admin";
import { platformLabel } from "@/lib/vehicles/label";

const CANDIDATE_CAP = 50;

/** Why `recommend_listings` picked a part: a kind of evidence, never a
 *  sentence (PRD FT-3). The first two are about one of the member's cars. */
export type RecommendationEvidence = "seller_stated" | "source_model" | "saved_alike" | "popular";

type GarageCarRef = { make: string | null; model: string | null };

/**
 * What a recommended card says about the member's car, written from the one
 * fit vocabulary (FT-1). "Fits {car}" is set only for a seller-stated fit that
 * covers the car (FT-2); the co-save and popularity picks say nothing.
 */
export function recommendationEvidence(
  kind: string | null | undefined,
  car: GarageCarRef | null | undefined
): Pick<ListingCardData, "match_evidence" | "fits_car_name"> {
  if ((kind === "seller_stated" || kind === "source_model") && car?.make) {
    const evidence = matchEvidenceForCar(kind, car);
    return { match_evidence: evidence, fits_car_name: fitIsStated(evidence) ? platformLabel(car) : null };
  }
  return { match_evidence: null, fits_car_name: null };
}

/**
 * P1 rule-based recommendations (PRD §7.6 — no LLM):
 *  1. For the member's cars, by the Marketplace's own fit rule
 *     (`listing_vehicle_fit`): parts whose seller-stated fitment covers a car
 *     in the garage, year included, then parts that came off the same make
 *     and model with no stated fitment for it. The second is never a fit.
 *  2. Co-save: listings saved by people who saved the same things as you.
 *  3. Fallback: most-saved active listings.
 * Uses the admin client for aggregate save counts (RLS keeps individual saves
 * private to actors/target-owners; aggregates are anonymous).
 *
 * Each rule only pulls the rows it can score — matches, co-savers, and
 * fallback candidates are filtered in the query itself (.eq/.in/.not/.limit)
 * so the JS scoring pass below works over a bounded candidate set rather
 * than a wide unfiltered scan.
 */
export async function recommendListings(
  userId: string,
  limit = 8
): Promise<ListingCardData[]> {
  // #105: the cards it hydrates carry listing photos, shown on Home.
  const admin = createAdminClient({ signPhotos: true });
  // One statement: `recommend_listings` (migration 20260928121000) runs the
  // three rules below in the database — the chain here was up to eight
  // dependent reads. Service-role only, like the reads it replaces.
  const { data: ranked, error } = await admin.rpc("recommend_listings", { p_user: userId, p_limit: limit });
  if (!error && ranked) {
    if (!ranked.length) return [];
    const carIds = [...new Set(ranked.map((r) => r.car_id).filter(Boolean))] as string[];
    const [cards, { data: cars }] = await Promise.all([
      hydrateListingCards(admin, ranked),
      carIds.length
        ? admin.from("cars").select("id, make, model").in("id", carIds)
        : Promise.resolve({ data: [] as { id: string; make: string | null; model: string | null }[] }),
    ]);
    const carById = new Map((cars ?? []).map((c) => [c.id, c]));
    const rowById = new Map(ranked.map((r) => [r.id, r]));
    return cards.map((card): ListingCardData => {
      const row = rowById.get(card.id);
      return { ...card, ...recommendationEvidence(row?.evidence, row?.car_id ? carById.get(row.car_id) : null) };
    });
  }
  reportError("[recommendations] recommend_listings unavailable, falling back to per-rule reads", error);
  return recommendListingsByRule(admin, userId, limit);
}

/** The per-rule reads `recommend_listings` replaced — kept as the fallback
 *  for a database without that function. */
async function recommendListingsByRule(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  limit: number
): Promise<ListingCardData[]> {
  const picks = new Map<string, number>(); // listing_id → score
  // listing_id → the fit evidence and the garage car it is about (rule 1 only)
  const garageEvidence = new Map<string, { kind: RecommendationEvidence; car: GarageCarRef }>();

  const [{ data: garage }, { data: mySaves }] = await Promise.all([
    admin.from("cars").select("make, model, year").eq("owner_id", userId).order("created_at", { ascending: false }),
    // The member's newest saved listings: rule 2 uses CANDIDATE_CAP of them,
    // so that is all that is asked for (N718: it read every save of every
    // kind, which stops at 1,000 rows, and then kept the listings among them).
    admin
      .from("saves")
      .select("target_type, target_id")
      .eq("user_id", userId)
      .eq("target_type", "listing")
      .order("created_at", { ascending: false })
      .limit(CANDIDATE_CAP),
  ]);

  // Rule 1 — parts for the member's cars. Candidates come from the
  // Marketplace's fit index (the newest parts that name a garage car's make
  // and model, stated or by source car); each is then judged by the same
  // `explainMatch` the cards use, so a part whose stated years miss the car
  // is not a pick, and a part off the same model is never called a fit.
  const platforms = (garage ?? []).filter((c) => c.make && c.model);
  if (platforms.length) {
    const key = (make: string, model: string) => `${make.toLowerCase()}|${model.toLowerCase()}`;
    const platformKeys = new Set(platforms.map((c) => key(c.make!, c.model!)));
    const { data: fitRows } = await admin
      .from("listing_vehicle_fit")
      .select("listing_id, make_key, model_key")
      .in("make_key", [...new Set(platforms.map((c) => c.make!.toLowerCase()))])
      .in("model_key", [...new Set(platforms.map((c) => c.model!.toLowerCase()))])
      .neq("seller_id", userId)
      .order("published_at", { ascending: false })
      .limit(CANDIDATE_CAP * 4);
    const candidateIds = [
      ...new Set((fitRows ?? []).filter((r) => platformKeys.has(`${r.make_key}|${r.model_key}`)).map((r) => r.listing_id)),
    ].slice(0, CANDIDATE_CAP);

    if (candidateIds.length) {
      const [{ data: claims }, { data: candidates }] = await Promise.all([
        admin
          .from("listing_fitments")
          .select("listing_id, make, model, year_start, year_end")
          .in("listing_id", candidateIds)
          .limit(CANDIDATE_CAP * 20),
        admin.from("listings").select("id, source_car_id").in("id", candidateIds),
      ]);
      const sourceIds = [...new Set((candidates ?? []).map((l) => l.source_car_id).filter(Boolean))] as string[];
      const { data: sourceCars } = sourceIds.length
        ? await admin.from("cars").select("id, make, model, is_public").in("id", sourceIds)
        : { data: [] as { id: string; make: string | null; model: string | null; is_public: boolean }[] };
      const sourceById = new Map((sourceCars ?? []).map((c) => [c.id, c]));
      const claimsByListing = new Map<string, FitmentClaim[]>();
      for (const claim of claims ?? []) {
        claimsByListing.set(claim.listing_id, [...(claimsByListing.get(claim.listing_id) ?? []), claim]);
      }
      for (const listing of candidates ?? []) {
        const source = listing.source_car_id ? sourceById.get(listing.source_car_id) : null;
        for (const car of platforms) {
          // A private source car is not evidence, as in the Marketplace.
          const evidence = explainMatch(car, claimsByListing.get(listing.id) ?? [], source?.is_public ? source : null);
          if (!shownForCar(evidence)) continue;
          const stated = fitIsStated(evidence);
          picks.set(listing.id, (picks.get(listing.id) ?? 0) + (stated ? 12 : 10));
          garageEvidence.set(listing.id, { kind: stated ? "seller_stated" : "source_model", car });
          break;
        }
      }
    }
  }

  // Rule 2 — co-save neighbors.
  const savedListingIds = (mySaves ?? [])
    .filter((s) => s.target_type === "listing")
    .map((s) => s.target_id);
  if (savedListingIds.length) {
    const { data: coSavers } = await admin
      .from("saves")
      .select("user_id")
      .eq("target_type", "listing")
      .in("target_id", savedListingIds.slice(0, CANDIDATE_CAP))
      .neq("user_id", userId)
      .limit(CANDIDATE_CAP);
    const neighborIds = [...new Set((coSavers ?? []).map((s) => s.user_id))].slice(
      0,
      CANDIDATE_CAP
    );
    if (neighborIds.length) {
      const { data: neighborSaves } = await admin
        .from("saves")
        .select("target_id")
        .eq("target_type", "listing")
        .in("user_id", neighborIds)
        .not("target_id", "in", `(${savedListingIds.join(",")})`)
        .limit(CANDIDATE_CAP);
      for (const save of neighborSaves ?? []) {
        picks.set(save.target_id, (picks.get(save.target_id) ?? 0) + 3);
      }
    }
  }

  // Rule 3 — popularity fallback.
  if (picks.size < limit) {
    const { data: popular } = await admin
      .from("saves")
      .select("target_id")
      .eq("target_type", "listing")
      .limit(CANDIDATE_CAP);
    for (const save of popular ?? []) {
      picks.set(save.target_id, (picks.get(save.target_id) ?? 0) + 1);
    }
  }

  if (!picks.size) return [];

  const ranked = [...picks.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);

  // Keep only active listings not sold by the user themselves, in rank
  // order, then hydrate through the same path as the Marketplace grid so a
  // recommendation carries the identical card data — cover, source car,
  // seller trust, watch count — plus its fit evidence, when it has any.
  const { data: listings } = await admin
    .from("listings")
    .select(
      "id, title, price_cents, shipping_cents, condition, location, part_number, seller_id, source_car_id, status"
    )
    .in("id", ranked.slice(0, limit * 3));
  const byId = new Map((listings ?? []).map((l) => [l.id, l]));
  const chosen: NonNullable<typeof listings> = [];
  for (const id of ranked) {
    const listing = byId.get(id);
    if (!listing || listing.status !== "active" || listing.seller_id === userId) continue;
    chosen.push(listing);
    if (chosen.length >= limit) break;
  }
  if (!chosen.length) return [];

  const cards = await hydrateListingCards(admin, chosen);
  return cards.map((card): ListingCardData => {
    const picked = garageEvidence.get(card.id);
    return { ...card, ...recommendationEvidence(picked?.kind, picked?.car) };
  });
}
