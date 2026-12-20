import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { carTitle, platformLabel } from "@/lib/vehicles/label";

/**
 * Shared fit logic and its one vocabulary (PRD FT-1 to FT-4). A part is called
 * a fit for a car only when the listing's own fitment covers that car; a part
 * that came off the same make and model is described as that, never as a fit.
 *
 * Extracted from src/lib/marketplace/query.ts so the listing detail page can
 * reuse the exact same rule the marketplace cards use, instead of a
 * hand-rolled comparison that could quietly drift from it.
 */

export type GarageFitmentIndex = Map<string, string>;

export type GarageCar = {
  make: string | null;
  model: string | null;
  year: number | null;
};

function fitKey(make: string, model: string): string {
  return `${make.toLowerCase()}|${model.toLowerCase()}`;
}

/** Builds a make+model → car label ("Volkswagen Golf R") index from a viewer's garage. */
export function buildGarageFitmentIndex(
  cars: { make: string | null; model: string | null }[]
): GarageFitmentIndex {
  const index: GarageFitmentIndex = new Map();
  for (const car of cars) {
    if (car.make && car.model) {
      index.set(fitKey(car.make, car.model), platformLabel(car));
    }
  }
  return index;
}

/** A seller-stated fitment claim (listing_fitments, 0025). */
export type FitmentClaim = {
  make: string;
  model: string;
  year_start: number | null;
  year_end: number | null;
};

/**
 * Matches structured seller-stated fitment rows against a garage. Exact
 * case-insensitive make+model; a claim with year bounds also requires the
 * car's known year inside them. An unknown year is not evidence for a bounded
 * claim. Returns the first matching car's make and model, else null.
 */
export function matchFitmentClaims(cars: GarageCar[], claims: FitmentClaim[]): string | null {
  for (const car of cars) {
    if (!car.make || !car.model) continue;
    const key = fitKey(car.make, car.model);
    for (const claim of claims) {
      if (fitKey(claim.make, claim.model) !== key) continue;
      if (car.year === null && (claim.year_start !== null || claim.year_end !== null)) continue;
      if (car.year !== null) {
        if (claim.year_start !== null && car.year < claim.year_start) continue;
        if (claim.year_end !== null && car.year > claim.year_end) continue;
      }
      return platformLabel(car);
    }
  }
  return null;
}

export type MatchEvidence = {
  kind: "seller_stated" | "source_model" | "year_needed" | "outside_years" | "unknown";
  label: string;
  detail: string;
};

/**
 * The one vocabulary for why a part is shown for a car (PRD FT-1). Every
 * screen that says it (cards, Home, recommendations, the item page) takes its
 * words from here, by kind. Nothing groups or filters on the words (FT-3):
 * use the kind, or `shownForCar`.
 *
 * `modelKnown` is false when the car is a make with no model chosen.
 */
export function matchEvidence(kind: MatchEvidence["kind"], modelKnown = true): MatchEvidence {
  switch (kind) {
    case "seller_stated":
      return { kind, label: modelKnown ? "Seller-stated vehicle match" : "Seller lists this make", detail: "The seller supplied compatible vehicle information. Confirm the exact model, year and part number before buying." };
    case "source_model":
      return { kind, label: modelKnown ? "From the same vehicle model" : "From the same vehicle make", detail: "This describes the source build only. It is not verified compatibility for your vehicle." };
    case "year_needed":
      return { kind, label: "Vehicle year needed", detail: "The seller's compatibility claim has year limits. Choose a year to check them." };
    case "outside_years":
      return { kind, label: "Outside the seller's stated years", detail: "Your selected year is outside the seller's listed range. Source-car similarity does not override this." };
    default:
      return { kind: "unknown", label: "Compatibility not confirmed", detail: "Check the part number, measurements and seller's notes before buying." };
  }
}

/** The evidence, naming which of the viewer's cars it is about. */
export function matchEvidenceForCar(kind: MatchEvidence["kind"], car: { make: string | null; model: string | null }): MatchEvidence {
  const evidence = matchEvidence(kind, Boolean(car.model));
  return { ...evidence, label: `${evidence.label} · ${platformLabel(car)}` };
}

/** Whether a part is shown as being for one of the viewer's cars: the seller
 *  stated a fit that covers it, or it came off the same model. */
export function shownForCar(evidence: Pick<MatchEvidence, "kind"> | null | undefined): boolean {
  return evidence?.kind === "seller_stated" || evidence?.kind === "source_model";
}

/**
 * Whether "Fits your {car}" may be said (PRD FT-2): only when the listing's
 * own fitment covers the car, year included where the seller gave years. A
 * part that only came off the same make and model is never called a fit.
 */
export function fitIsStated(evidence: Pick<MatchEvidence, "kind"> | null | undefined): boolean {
  return evidence?.kind === "seller_stated";
}

/** The most fitment rows read for one screen of cards. A screen that reaches
 *  it may be missing a part's rows, so it says nothing about fit. */
export const FITMENT_ROW_LIMIT = 1000;

/**
 * What a part card knows about fit (FT-3): the kind of evidence and which car
 * it is about. Never a sentence; the card takes its words from `fitLine`.
 */
export type PartFit = {
  kind: MatchEvidence["kind"];
  car: { year: number | null; make: string | null; model: string | null };
};

/**
 * The fit line on a part card, in the words of the PRD's fit table (FT-2),
 * or null for no line. `stated` is true only for "Fits your …", the one line
 * drawn as a claim.
 *
 * A car with no model is a make alone, and nothing is said from a shared make
 * (FT-4): no line, whatever the kind.
 *
 * `carNamed`: the page has already named the one car every part on it is
 * shown for (Home narrowed to a car), so a stated fit says only "Fits"
 * rather than repeating the car on every card.
 */
export function fitLine(
  fit: PartFit | null | undefined,
  { carNamed = false }: { carNamed?: boolean } = {}
): { text: string; stated: boolean } | null {
  if (!fit || !fit.car.make || !fit.car.model) return null;
  switch (fit.kind) {
    case "seller_stated":
      return { text: carNamed ? "Fits" : `Fits your ${carTitle(fit.car)}`, stated: true };
    case "source_model":
      return { text: "Same model as yours, check it fits", stated: false };
    case "year_needed":
      return { text: "Add your car's year to check", stated: false };
    case "outside_years":
      return { text: "Listed for other years", stated: false };
    default:
      return null;
  }
}

/**
 * The fit for the first of a member's cars a part is shown for, else the
 * first a year rules on, else none: the order Home and the Marketplace both
 * use when no one car is chosen.
 */
export function firstFit<Car extends PartFit["car"]>(
  cars: Car[],
  kindFor: (car: Car) => MatchEvidence["kind"]
): PartFit | null {
  let fallback: PartFit | null = null;
  for (const car of cars) {
    const kind = kindFor(car);
    const named = { year: car.year, make: car.make, model: car.model };
    if (shownForCar({ kind })) return { kind, car: named };
    if (!fallback && (kind === "year_needed" || kind === "outside_years")) fallback = { kind, car: named };
  }
  return fallback;
}

/** Shared card/detail explanation. Source provenance never becomes a fit guarantee. */
export function explainMatch(car: Pick<GarageCar, "make" | "model" | "year"> | null, claims: FitmentClaim[], source: { make: string | null; model: string | null } | null): MatchEvidence {
  if (!car?.make) return matchEvidence("unknown");
  const modelKnown = Boolean(car.model);
  const same = (make: string | null, model: string | null) => Boolean(make && make.toLowerCase() === car.make!.toLowerCase() && (!car.model || model?.toLowerCase() === car.model.toLowerCase()));
  const relevant = claims.filter(claim => same(claim.make, claim.model));
  if (relevant.some(claim => (car.year !== null || (claim.year_start === null && claim.year_end === null)) && (car.year === null || ((claim.year_start === null || car.year >= claim.year_start) && (claim.year_end === null || car.year <= claim.year_end))))) {
    return matchEvidence("seller_stated", modelKnown);
  }
  if (relevant.length) return matchEvidence(car.year === null ? "year_needed" : "outside_years");
  if (source && same(source.make, source.model)) return matchEvidence("source_model", modelKnown);
  return matchEvidence("unknown");
}

/**
 * Fetches the viewer's garage and returns both the raw rows and the
 * make+model index, for callers (like the listing detail page) that need
 * both the count (to tell "no garage" from "no match") and the lookup.
 */
export async function fetchGarageFitment(
  supabase: SupabaseClient<Database>,
  viewerId: string
): Promise<{
  cars: GarageCar[];
  index: GarageFitmentIndex;
}> {
  const { data: cars } = await supabase
    .from("cars")
    .select("make, model, year")
    .eq("owner_id", viewerId);

  return { cars: cars ?? [], index: buildGarageFitmentIndex(cars ?? []) };
}
