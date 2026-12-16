"use server";

import { STALE_MOD_SHEET } from "@/lib/mods/sheet-revision";
import { revalidatePath } from "@/lib/revalidate";
import { redirect } from "next/navigation";

import { slugify } from "@/lib/format";
import { deleteMediaIfUnreferenced, finalizeMediaUrls, scheduleMediaCleanup } from "@/lib/media-lifecycle";
import { schedulePublicPhotoSync } from "@/lib/media-public-copies";
import { isOwnedStorageUrl } from "@/lib/media-url";
import { MOD_CATEGORIES, type ModCategory } from "@/lib/mods/parse";
import { allowAction, rateLimitMessage, RATE_LIMITS } from "@/lib/rate-limit";
import type { PartLinkFields } from "@/lib/mods/part-link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { signedOwnPhotoUrl, signedPhotoUrl } from "@/lib/supabase/photo-signing";
import { capture } from "@/lib/analytics";
import { reportError } from "@/lib/monitoring";
import { confirmIdentity } from "@/lib/confirm-identity";
import { signsInWithPassword } from "@/lib/reauthentication";

import { decodeVin, decodeVinResult } from "@/lib/vehicles/vpic";
import { matchCatalogByName, resolveCatalogSelection } from "@/lib/vehicles/catalog";
import { carTitle } from "@/lib/vehicles/label";
import { nextCatalogIds, type CatalogIds } from "@/lib/cars/catalog-identity";
import type { Car, CarImage, ModStatus } from "@/lib/database.types";
import { isKnownPlace, placeWrite } from "@/lib/geo/regions";

export type ActionState = {
  error?: string;
  ok?: string;
  href?: string;
  /** Deletion needs fresh proof it's the owner (N41): which kind to offer. */
  reauth?: "password" | "oauth";
};

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/**
 * Add Car (brief §E): three identity paths into one insert.
 *
 * - `picker` (primary): catalog make/model ids from the DRVN vehicle catalog
 *   (0041) — the car lands as a recognized vehicle, not invented strings.
 * - `vin` (secondary): one vPIC decode establishes identity; the VIN stays
 *   private on the row. Wording is "VIN decoded", never "verified".
 * - `manual` (always available): free text for kit/import/gray-market cars —
 *   quietly matched against the catalog when the words happen to line up.
 *
 * The display strings (make/model/year) are the frozen snapshot; catalog ids
 * are references. A car has no name of its own: it is called what it is
 * ("2024 Volkswagen Golf R"), so every path must end with a make.
 */
export async function createCar(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();

  const mode = String(formData.get("mode") ?? "manual");
  const yearRaw = String(formData.get("year") ?? "").trim();
  let year = yearRaw ? Number(yearRaw) : null;
  if (year !== null && (!Number.isInteger(year) || year < 1900 || year > 2100)) {
    return { error: "Enter a valid year." };
  }

  let make: string | null = null;
  let model: string | null = null;
  let catalogMakeId: number | null = null;
  let catalogModelId: number | null = null;
  let identitySource: "picker" | "vin" | "manual" = "manual";
  let vin: string | null = null;
  let decoded: Awaited<ReturnType<typeof decodeVin>> = null;

  if (mode === "picker") {
    catalogMakeId = Number(formData.get("catalog_make_id")) || null;
    catalogModelId = Number(formData.get("catalog_model_id")) || null;
    if (!catalogMakeId || !catalogModelId) {
      return { error: "Pick the make and model — or switch to manual entry." };
    }
    const resolved = await resolveCatalogSelection(catalogMakeId, catalogModelId);
    if (!resolved) return { error: "That vehicle selection didn't resolve — try again." };
    make = resolved.make;
    model = resolved.model;
    identitySource = "picker";
  } else if (mode === "vin") {
    vin = String(formData.get("vin") ?? "").trim().toUpperCase() || null;
    if (!vin || vin.length < 11 || vin.length > 17) {
      return { error: "That VIN doesn't look right — 17 characters on modern cars." };
    }
    const result = await decodeVinResult(vin);
    if (result.status === "unavailable") {
      return {
        error:
          "VIN lookup is unavailable right now — choose the vehicle from the list or try later.",
      };
    }
    if (result.status === "undecoded") {
      return {
        error:
          "That VIN didn't decode. Check it, or choose the vehicle from the list instead.",
      };
    }
    decoded = result.decoded;
    make = decoded.make;
    model = decoded.model;
    year = year ?? decoded.year;
    identitySource = "vin";
  } else {
    make = String(formData.get("make") ?? "").trim() || null;
    model = String(formData.get("model") ?? "").trim() || null;
  }
  // The make is what a car is called at the least (cars.make is required).
  if (!make) return { error: "Enter at least the make." };

  // Manual words that happen to name a catalog vehicle quietly gain the
  // reference — automation without a prompt (brief principle 3).
  if (identitySource !== "picker" && make) {
    const match = await matchCatalogByName(make, model);
    catalogMakeId = match.makeId;
    catalogModelId = match.modelId;
  }

  const slug = `${slugify(carTitle({ year, make, model }))}-${crypto.randomUUID().slice(0, 6)}`;

  const { data, error } = await supabase
    .from("cars")
    .insert({
      owner_id: user.id,
      slug,
      make,
      model,
      year,
      vin,
      trim: decoded?.trim ?? null,
      engine: decoded?.engine ?? null,
      drivetrain: decoded?.drivetrain ?? null,
      body_class: decoded?.bodyClass ?? null,
      vin_decoded_at: decoded ? new Date().toISOString() : null,
      catalog_make_id: catalogMakeId,
      catalog_model_id: catalogModelId,
      identity_source: identitySource,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };

  capture(user.id, { event: "vehicle_added", props: { identity_source: identitySource } });
  // Fire-and-forget search-index sync (brief §28) — never on the critical path.
  revalidatePath("/garage");
  redirect(`/garage/${data.id}/edit`);
}

export async function updateCar(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();

  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Car not found." };

  const yearRaw = String(formData.get("year") ?? "").trim();
  const tagsRaw = String(formData.get("tags") ?? "").trim();

  // VIN decode (0025): the VIN is the verification input, the decoded fields
  // are the fitment key. A new/changed VIN triggers one vPIC decode; decoded
  // identity fills make/model/year only where the form left them blank (the
  // owner's own words win), while trim/engine/drivetrain/body always come
  // from the decode — they have no manual fields to fight with.
  const vinRaw = String(formData.get("vin") ?? "").trim().toUpperCase();
  if (vinRaw && (vinRaw.length < 11 || vinRaw.length > 17)) {
    return { error: "That VIN doesn't look right — 17 characters on modern cars." };
  }
  const { data: existingCar, error: existingError } = await supabase
    .from("cars")
    .select("slug, make, model, catalog_make_id, catalog_model_id")
    .eq("id", id)
    .maybeSingle();
  if (existingError || !existingCar) return { error: "Car not found." };
  // The VIN isn't a readable column (20261004160000); the owner gets it here.
  const { data: existingVin, error: vinError } = await supabase.rpc("my_car_vin", { p_car: id });
  if (vinError) return { error: "Couldn't load this car. Nothing was changed — try again." };
  const existing = { ...existingCar, vin: existingVin ?? null };

  let make = String(formData.get("make") ?? "").trim() || null;
  let model = String(formData.get("model") ?? "").trim() || null;
  let year = yearRaw ? Number(yearRaw) : null;
  if (year !== null && (!Number.isInteger(year) || year < 1900 || year > 2100)) {
    return { error: "Enter a valid year." };
  }
  let decodedFields: Partial<Car> = {};
  let decodeNote: string | undefined;
  if (vinRaw && vinRaw !== (existing?.vin ?? "")) {
    const decoded = await decodeVin(vinRaw);
    if (decoded) {
      make = make ?? decoded.make;
      model = model ?? decoded.model;
      year = year ?? decoded.year;
      decodedFields = {
        trim: decoded.trim,
        engine: decoded.engine,
        drivetrain: decoded.drivetrain,
        body_class: decoded.bodyClass,
        vin_decoded_at: new Date().toISOString(),
      };
    } else {
      decodeNote =
        "Saved — but the VIN couldn't be decoded right now, so check make/model/year yourself.";
    }
  } else if (!vinRaw && existing?.vin) {
    // VIN removed: keep make/model/year (they're the car's identity either
    // way) but drop the decode provenance.
    decodedFields = { vin_decoded_at: null };
  }
  // The make is what a car is called at the least (cars.make is required).
  if (!make) return { error: "Make is required." };
  // The catalogue's ids follow the words (src/lib/cars/catalog-identity.ts):
  // kept, retaken, or cleared, never left naming another car. A car typed by
  // hand that the catalogue never matched gains them here once its words
  // name a catalogue make and model (G-7 links here to fix that).
  let catalogIds: Partial<CatalogIds>;
  try {
    catalogIds = await nextCatalogIds(
      { make: existingCar.make, model: existingCar.model, makeId: existingCar.catalog_make_id, modelId: existingCar.catalog_model_id },
      { make, model },
      {
        match: matchCatalogByName,
        modelName: async (modelId) => {
          const { data, error: nameError } = await supabase.from("catalog_models").select("name").eq("id", modelId).maybeSingle();
          if (nameError) throw nameError;
          return data?.name ?? null;
        },
      },
    );
  } catch {
    return { error: "Couldn't check the car's make and model. Nothing was changed — try again." };
  }

  const { data: updated, error } = await supabase
    .from("cars")
    .update({
      make,
      model,
      year,
      vin: vinRaw || null,
      ...decodedFields,
      ...catalogIds,
      color: String(formData.get("color") ?? "").trim() || null,
      about: String(formData.get("about") ?? "").trim() || null,
      tags: tagsRaw ? tagsRaw.split(",").map((t) => t.trim()).filter(Boolean) : [],
      is_public: formData.get("is_public") === "on",
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!updated) return { error: "Car not found." };

  // The public/private switch decides whether the car's photos may have
  // public copies: withdraw them now if it was just hidden, make them if it
  // was just shown (src/lib/media-public-copies.ts).
  schedulePublicPhotoSync(user.id);
  // Covers edits AND the public/private toggle: syncCarToSearch removes an
  // ineligible car (and its posts) from the index, or re-adds them.
  revalidatePath("/garage");
  revalidatePath(`/cars/${existing.slug}`);
  return { ok: decodeNote || "Changes saved." };
}

/**
 * Which generation is this car? Asked on the sheet on a changeover year
 * (readiness 83; vehicles.md, "Generations"). The owner updates their own car
 * (RLS); car_generation_before_write keeps the choice only when it fits the
 * car's model and year and marks it 'owner' — so the row is checked after the
 * write rather than trusted.
 */
export async function setCarGeneration(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireUser();
  const carId = String(formData.get("car_id") ?? "");
  const generationId = Number(formData.get("generation_id"));
  if (!carId || !Number.isInteger(generationId) || generationId <= 0) return { error: "Pick a generation." };

  const { data: updated, error } = await supabase
    .from("cars")
    .update({ generation_id: generationId, updated_at: new Date().toISOString() })
    .eq("id", carId)
    .select("slug, generation_id, generation_source")
    .maybeSingle();
  if (error) {
    reportError("[garage] set generation failed", { carId, code: error.code });
    return { error: "Couldn't save that. Try again." };
  }
  if (!updated) return { error: "Car not found." };
  if (updated.generation_id !== generationId || updated.generation_source !== "owner") {
    return { error: "That generation doesn't fit this car's model and year." };
  }
  revalidatePath("/garage");
  revalidatePath(`/cars/${updated.slug}`);
  return { ok: "Generation saved." };
}

export async function deleteCar(
  _previous: ActionState,
  formData: FormData
): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Car is missing." };
  const { error } = await supabase.from("cars").delete().eq("id", id);
  if (error) return { error: error.message };
  // The delete queued the car's photos (and its posts') for removal
  // (20261107203000); take them down now rather than at the next daily run.
  scheduleMediaCleanup(user.id);

  // Deleting an already-absent id is the desired state after a response was
  // lost. RLS still prevents this call from changing anybody else's car.
  revalidatePath("/garage");
  return { ok: "Car deleted.", href: "/garage" };
}

export type ModItemInput = {
  /** Stable for saved and unfiled rows so response-loss replay converges. */
  id: string;
  group_label: string;
  brand: string | null;
  product: string | null;
  /** Carried onto the listing when this line is released for sale. */
  part_number?: string | null;
  /** Heuristic-parser output; free text, no DB enum (see src/lib/mods/parse.ts). */
  category?: string | null;
  /** Heuristic-parser confidence 0–1, or null for hand-entered/legacy rows. */
  confidence?: number | null;
  raw_text: string;
  position: number;
  /**
   * Whether the part is still on the car. Removing is a state, not a delete
   * (A-2): the editor keeps sending a removed line with its id, and the
   * database keeps the record so the build sheet can say "came off this car".
   * Omitting the line entirely is still how a true delete is expressed.
   */
  status?: ModStatus;
  /** Link-added parts (L-1…L-4). Round-tripped by the editor because these
   *  columns ARE in save_mod_items' column lists — dropping them from a save
   *  would silently clear a thumbnail the owner imported. */
  product_url?: string | null;
  image_url?: string | null;
  source_domain?: string | null;
  ref_price_cents?: number | null;
  /** No currency means no price; the database refuses the half-state. */
  ref_price_currency?: string | null;
  /** "What came off": a factory part that came off when a mod went on. */
  origin?: "aftermarket" | "stock";
};

/** The sheet exactly as save_mod_items receives it, so a lost save can be
 *  compared with what the database holds (mod_sheet_revision_if_matches). */
function modSheetPayload(items: ModItemInput[], userId: string) {
  // These three render on the public build page, so none is taken as typed:
  // the link must be http(s), the thumbnail must be one this member uploaded
  // (an arbitrary host is a tracking pixel on somebody's build), and the
  // domain shown beside the link is always the link's own.
  const linkOf = (raw: string | null | undefined) => {
    if (!raw) return null;
    try {
      const url = new URL(raw);
      return url.protocol === "http:" || url.protocol === "https:" ? url : null;
    } catch {
      return null;
    }
  };
  return items.map((item) => {
    const link = linkOf(item.product_url);
    return {
    id: item.id,
    group_label: item.group_label || "Other",
    brand: item.brand,
    product: item.product,
    part_number: item.part_number ?? null,
    category: MOD_CATEGORIES.includes(item.category as ModCategory)
      ? (item.category as ModCategory)
      : null,
    confidence:
      typeof item.confidence === "number" && Number.isFinite(item.confidence)
        ? Math.min(1, Math.max(0, item.confidence))
        : null,
    raw_text: item.raw_text,
    // `removed_at` is deliberately absent: the function derives it, so a line
    // that came off last month keeps that date through every later save.
    status: item.status === "removed" ? "removed" : "installed",
    product_url: link ? link.toString() : null,
    image_url: item.image_url && isOwnedStorageUrl(item.image_url, userId) ? item.image_url : null,
    source_domain: link ? link.hostname.replace(/^www\./, "").toLowerCase() : null,
    ref_price_cents:
      typeof item.ref_price_cents === "number" && Number.isFinite(item.ref_price_cents)
        ? Math.max(0, Math.round(item.ref_price_cents))
        : null,
    ref_price_currency: item.ref_price_currency ?? null,
    origin: item.origin === "stock" ? "stock" : "aftermarket",
    };
  });
}

/** Every write to a build line takes the sheet's lock (20261108110200); a
 *  write made elsewhere at the same instant can make the database roll one of
 *  them back whole. Nothing was written, so trying again is safe. */
const SHEET_WRITE_COLLIDED = "Another change to this build was saving at the same moment. Nothing was saved — try again.";

/**
 * Undoes the "release a part" link between a build line and the listing it
 * spawned (a listing pulled down or repurposed left "For sale" on the line).
 *
 * One database call (OS-W23 follow-up): unlink_mod_listing checks the sheet is
 * still the revision this editor loaded, unlinks under the sheet's lock and
 * hands back the revision that write produced. Reading the revision before
 * and after in separate requests let a line another tab added in between be
 * folded into the revision the editor adopted, and its next save deleted it.
 */
export async function unlinkModListing(
  carId: string,
  modItemId: string,
  expectedRevision: string
): Promise<ActionState & { revision?: string; stale?: boolean }> {
  const { supabase } = await requireUser();
  if (!carId || !modItemId) return { error: "Missing build line." };
  if (!expectedRevision) return { error: "Reload the build before changing it." };

  const { data, error } = await supabase.rpc("unlink_mod_listing", {
    p_car: carId,
    p_mod_item: modItemId,
    p_expected_revision: expectedRevision,
  });
  if (error?.code === "40001" && error.hint === "stale_mod_sheet") return { error: STALE_MOD_SHEET, stale: true };
  if (error?.code === "40P01") return { error: SHEET_WRITE_COLLIDED };
  if (error?.code === "42501") return { error: "That car isn't in your garage." };
  if (error?.code === "P0002") return { error: "That line isn't on this build any more. Reload to see the latest." };
  if (error) return { error: "Couldn't remove the link. Nothing changed — try again." };
  const done = data as unknown as { revision?: string; listing_id?: string | null } | null;
  if (!done?.revision) return { error: "Couldn't remove the link. Nothing changed — try again." };

  const { data: car } = await supabase.from("cars").select("slug").eq("id", carId).maybeSingle();
  revalidatePath(`/garage/${carId}/edit`);
  if (car?.slug) revalidatePath(`/cars/${car.slug}`);
  if (done.listing_id) revalidatePath(`/listings/${done.listing_id}`);
  return { ok: "Link removed.", revision: done.revision };
}

/**
 * N65 follow-up: after a save's response was lost, the editor asks whether
 * the sheet is exactly what that save sent. If so it gets the current
 * revision (its own write committed); otherwise null, and its next save is
 * still checked against the revision it loaded.
 */
export async function confirmLostModSave(carId: string, items: ModItemInput[]): Promise<string | null> {
  const { supabase, user } = await requireUser();
  if (!carId || items.length > 200) return null;
  const { data, error } = await supabase.rpc("mod_sheet_revision_if_matches", {
    p_car: carId,
    p_items: modSheetPayload(items, user.id),
  });
  return error ? null : (data ?? null);
}

/**
 * Saves the mod sheet.
 *
 * One database function applies the whole desired sheet transactionally.
 * Existing ids update in place so listing links survive; stable new ids make a
 * repeated request converge after a committed response is lost.
 */
export async function saveModItems(
  carId: string,
  items: ModItemInput[],
  expectedRevision: string
): Promise<ActionState & { revision?: string; stale?: boolean }> {
  const { supabase, user } = await requireUser();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!carId || !expectedRevision || items.length > 200 || items.some((item) => !uuid.test(item.id))) {
    return { error: "The modification sheet is invalid. Reload and try again." };
  }
  if (new Set(items.map((item) => item.id)).size !== items.length) {
    return { error: "The modification sheet contains duplicate lines." };
  }

  // Ownership is enforced by RLS, but check up front for a clean error.
  const { data: car, error: carError } = await supabase
    .from("cars")
    .select("id, slug, owner_id")
    .eq("id", carId)
    .maybeSingle();
  if (carError || !car || car.owner_id !== user.id) return { error: "Car not found." };

  const payload = modSheetPayload(items, user.id);
  const { data, error } = await supabase.rpc("save_mod_items", {
    p_car_id: carId,
    p_items: payload,
    p_expected_revision: expectedRevision,
  });
  if (error?.code === "40001" && error.hint === "stale_mod_sheet") return { error: STALE_MOD_SHEET, stale: true };
  if (error?.code === "40P01") return { error: SHEET_WRITE_COLLIDED };
  if (error) return { error: error.message };
  const saved = data as unknown as { outcome?: string; revision?: string } | null;
  if (saved?.outcome !== "saved") {
    return { error: "The modification sheet was not saved." };
  }

  // Mods are searchable build content (brief §20) — resync the car's document.
  revalidatePath(`/garage/${carId}/edit`);
  revalidatePath(`/cars/${car.slug}`);
  return { ok: "Build saved.", revision: saved.revision };
}

/**
 * L-1: "Add mod" opens on *Paste a product link*.
 *
 * Throttled well below the listing importer's limit in cost but above it in
 * count (`RATE_LIMITS.fetchPartLink`, 30/hour): one page fetch and one
 * thumbnail is cheap, and somebody filling in a build sheet in one sitting
 * pastes a lot of links. A refusal is never fatal — typing the part in stays
 * first-class, which is why every failure here returns a sentence the editor
 * can show beside the field rather than throwing.
 */
export async function readPartLink(url: string): Promise<
  { ok: true; part: PartLinkFields } | { ok: false; error: string }
> {
  const { user } = await requireUser();
  const trimmed = (url ?? "").trim();
  if (!trimmed || trimmed.length > 2000) {
    return { ok: false, error: "Paste a link to the part's page." };
  }
  if (!(await allowAction(RATE_LIMITS.fetchPartLink, user.id))) {
    return { ok: false, error: rateLimitMessage(RATE_LIMITS.fetchPartLink) };
  }
  const { fetchPartLink } = await import("@/lib/mods/part-link");
  const result = await fetchPartLink(trimmed, user.id);
  if (!result.ok) return { ok: false, error: result.error };
  // The mod line's fields only: where the fetch landed is the agent's provenance, not part of the line.
  const { ok, fetched_url: fetchedUrl, ...part } = result;
  void fetchedUrl;
  // #105: the thumbnail was just stored in a private bucket; the editor shows it signed.
  // Their own folder only: this signs what the fetch handed back, not a guarded read (N940).
  return { ok, part: { ...part, image_url: await signedOwnPhotoUrl(part.image_url, user.id) } };
}

/**
 * P-5. Which car this member actually means.
 *
 * The database refuses a car that isn't theirs (the 20260919181500 trigger);
 * this checks first so the refusal is a sentence rather than a 500. Setting
 * it to null is ordinary — "no main car" is a real answer, and every reader
 * falls back to newest-first.
 */
export async function setMainCar(
  _previous: ActionState,
  formData: FormData
): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  const raw = String(formData.get("car_id") ?? "").trim();
  const carId = raw || null;

  if (carId) {
    const { data: car } = await supabase
      .from("cars")
      .select("id, owner_id")
      .eq("id", carId)
      .maybeSingle();
    if (!car || car.owner_id !== user.id) return { error: "That car isn't in your garage." };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ main_car_id: carId })
    .eq("id", user.id);
  if (error) return { error: error.message };

  revalidatePath("/garage");
  revalidatePath("/home");
  revalidatePath("/profile");
  return { ok: carId ? "Main car set." : "Main car cleared." };
}

async function galleryChange(carId: string, operation: string, payload: Record<string, string | string[]>) {
  const { supabase, user } = await requireUser();
  const client = operation === "add" ? createAdminClient() : supabase;
  const { data, error } = await client.rpc("edit_car_gallery", { p_car: carId, p_operation: operation, p_payload: operation === "add" ? { ...payload, actor: user.id } : payload });
  if (error) return { error: "Couldn't save the gallery change. Refresh if the gallery changed, then try again." };
  revalidatePath(`/garage/${carId}/edit`);
  revalidatePath("/garage");
  const { data: car } = await supabase.from("cars").select("slug").eq("id", carId).maybeSingle();
  if (car) revalidatePath(`/cars/${car.slug}`);
  return { result: data as { ok: boolean; image?: CarImage; deleted_url?: string | null }, userId: user.id };
}

export async function addCarImage(carId: string, url: string): Promise<ActionState & { image?: CarImage }> {
  const { supabase, user } = await requireUser();
  if (!isOwnedStorageUrl(url, user.id)) return { error: "That image couldn't be verified. Try uploading it again." };
  const changed = await galleryChange(carId, "add", { url });
  if (changed.error) return { error: changed.error };
  await finalizeMediaUrls(supabase, [url]);
  // #105: the service role's answer is canonical; the gallery shows the photo at once.
  const image = changed.result?.image;
  return { image: image ? { ...image, url: await signedPhotoUrl(image.url) } : image };
}

export async function deleteCarImage(formData: FormData): Promise<ActionState> {
  const carId = String(formData.get("car_id") ?? "");
  const id = String(formData.get("image_id") ?? "");
  if (!carId || !id) return { error: "Missing image." };
  const changed = await galleryChange(carId, "delete", { id });
  if (changed.error) return { error: changed.error };
  if (changed.result?.deleted_url) await deleteMediaIfUnreferenced(changed.result.deleted_url, false, changed.userId);
  return { ok: "Photo deleted" };
}

export async function setCoverImage(formData: FormData): Promise<ActionState> {
  const { user } = await requireUser();
  const carId = String(formData.get("car_id") ?? "");
  const url = String(formData.get("url") ?? "");
  if (!carId || !isOwnedStorageUrl(url, user.id)) return { error: "Choose one of your gallery photos." };
  const changed = await galleryChange(carId, "cover", { url });
  return changed.error ? { error: changed.error } : { ok: "Cover saved" };
}

/** The complete desired order makes a retry idempotent, including arrow moves. */
export async function reorderCarImages(carId: string, orderedIds: string[]): Promise<ActionState> {
  if (!carId || orderedIds.length > 48) return { error: "Invalid gallery order." };
  const changed = await galleryChange(carId, "reorder", { ids: orderedIds });
  return changed.error ? { error: changed.error } : { ok: "Order saved" };
}

export type ShowcasePinInput = {
  x: number;
  y: number;
  modItemId: string | null;
  label: string;
};

/**
 * The annotated showcase (§U): ONE image, up to 8 pins, each snapshotting its
 * label. N66: replaced by one database function in one transaction
 * (replace_car_showcase), which checks the owner, the photo and every pin's
 * part before touching anything — a failed save leaves the old showcase.
 */
export async function saveShowcase(
  carId: string,
  imageUrl: string,
  pins: ShowcasePinInput[],
): Promise<ActionState> {
  const { supabase } = await requireUser();
  if (!carId) return { error: "Missing car." };

  const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));
  const sane = pins
    .filter((pin) => Number.isFinite(pin.x) && Number.isFinite(pin.y) && pin.label.trim())
    .slice(0, 8)
    .map((pin) => ({
      x: clamp(pin.x),
      y: clamp(pin.y),
      mod_item_id: pin.modItemId,
      label: pin.label.trim().slice(0, 80),
    }));

  const { error } = await supabase.rpc("replace_car_showcase", {
    p_car: carId,
    p_image_url: imageUrl,
    p_pins: sane,
  });
  if (error) {
    // The function's own refusals are written for the member (22023).
    return { error: error.code === "22023" ? error.message : "Couldn't save the showcase. Your previous one is unchanged." };
  }

  const { data: car } = await supabase.from("cars").select("slug").eq("id", carId).maybeSingle();
  revalidatePath(`/garage/${carId}/edit`);
  if (car) revalidatePath(`/cars/${car.slug}`);
  return { ok: sane.length ? "Showcase saved" : "Showcase cleared" };
}

/** Cover framing (§S3): stores the 0..1 focal point; the photo is untouched. */
export async function setCoverFocal(formData: FormData): Promise<ActionState> {
  const { supabase } = await requireUser();
  const carId = String(formData.get("car_id") ?? "");
  const x = Number(formData.get("focal_x"));
  const y = Number(formData.get("focal_y"));
  if (!carId || !Number.isFinite(x) || !Number.isFinite(y)) return { error: "Bad focal point." };
  const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));
  const { data, error } = await supabase
    .from("cars")
    .update({ cover_focal_x: clamp(x), cover_focal_y: clamp(y) })
    .eq("id", carId).select("id").maybeSingle();
  if (error || !data) return { error: "Couldn't save this change. Try again." };
  revalidatePath(`/garage/${carId}/edit`);
  revalidatePath("/garage");
  return { ok: "Framing saved" };
}

/** Lets the owner describe a photo for screen readers / SEO alt text. */
export async function updateCarImageAlt(formData: FormData): Promise<ActionState> {
  const { supabase } = await requireUser();
  const carId = String(formData.get("car_id") ?? "");
  const imageId = String(formData.get("image_id") ?? "");
  const alt = String(formData.get("alt") ?? "").trim().slice(0, 200);
  if (!imageId) return { error: "Missing image." };

  const { data, error } = await supabase
    .from("car_images")
    .update({ alt: alt || null })
    .eq("id", imageId).eq("car_id", carId).select("id").maybeSingle();
  if (error || !data) return { error: "Couldn't save this change. Try again." };

  if (carId) revalidatePath(`/garage/${carId}/edit`);
  return { ok: "Saved" };
}

export async function updateNotificationPrefs(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const { supabase, user } = await requireUser();

  const { NOTIFICATION_PREFS } = await import("@/lib/notification-prefs");
  const prefs = Object.fromEntries(
    NOTIFICATION_PREFS.map((p) => [p.key, formData.get(`pref_${p.key}`) === "on"])
  );

  const { error } = await supabase
    .from("profiles")
    // Members can update only some profile columns; updated_at isn't one of
    // them, and sending it made Postgres refuse the whole save.
    .update({ notification_prefs: prefs })
    .eq("id", user.id);
  if (error) return { error: error.message };

  revalidatePath("/notifications");
  revalidatePath("/settings");
  return {};
}

export async function updateProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();

  const displayName = String(formData.get("display_name") ?? "").trim();
  if (!displayName) return { error: "Display name is required." };
  if (displayName.length > 80) return { error: "Keep the display name under 80 characters." };

  const bio = String(formData.get("bio") ?? "").trim();
  if (bio.length > 1000) return { error: "Keep the bio under 1000 characters." };

  const links = ["website", "instagram", "youtube"]
    .map((label) => ({ label, url: String(formData.get(`link_${label}`) ?? "").trim() }))
    .filter((l) => l.url)
    .filter((l) => /^https?:\/\//.test(l.url));

  // Avatar upload happens client-side into the `avatars` bucket; only the URL
  // arrives here. An empty value leaves the existing avatar alone.
  const avatarUrl = String(formData.get("avatar_url") ?? "").trim();
  if (avatarUrl && !isOwnedStorageUrl(avatarUrl, user.id)) {
    return { error: "That image couldn't be verified. Try uploading it again." };
  }

  // Snapshot the outgoing avatar before it's overwritten, so the replaced
  // object can be GC'd once nothing references it.
  let previousAvatarUrl: string | null = null;
  if (avatarUrl) {
    const { data: current } = await supabase
      .from("profiles")
      .select("avatar_url")
      .eq("id", user.id)
      .maybeSingle();
    previousAvatarUrl = current?.avatar_url ?? null;
  }

  // Settings carries the country; the profile editor doesn't. Only write it
  // when the submitting form holds it, so the shorter form can't blank it.
  // Settings no longer asks for a region (PRD 2026-12 §8): one a member
  // entered earlier is kept, and cleared only when they change the country
  // it belonged to (profiles_region_needs_country).
  let place: { country: string | null; region?: null } | null = null;
  if (formData.has("country")) {
    const country = String(formData.get("country") ?? "").trim() || null;
    if (country && !isKnownPlace(country)) {
      return { error: "Pick a country from the list." };
    }
    // A lookup that failed is not a changed country: stop, rather than
    // clear a region the member never touched.
    const { data: stored, error: storedError } = await supabase
      .from("profiles")
      .select("country")
      .eq("id", user.id)
      .maybeSingle();
    place = placeWrite(storedError ? undefined : stored, country);
    if (!place) return { error: "Couldn't save your settings. Try again." };
  }

  // P-9: a default for the sell form. Percent of the asking price, and a
  // floor below 10% is a typo rather than an intent.
  let offerFloor: { default_offer_floor_pct: number | null } | null = null;
  if (formData.has("default_offer_floor_pct")) {
    const raw = String(formData.get("default_offer_floor_pct") ?? "").trim();
    if (!raw) {
      offerFloor = { default_offer_floor_pct: null };
    } else {
      const pct = Number(raw);
      if (!Number.isInteger(pct) || pct < 10 || pct > 100) {
        return { error: "Lowest offer must be a whole number between 10 and 100." };
      }
      offerFloor = { default_offer_floor_pct: pct };
    }
  }

  // P-8: one line above the parts grid. Voice, not policy — the database
  // caps it at 180. Written only by a form that carries it, like the rest.
  let storeNote: { store_note: string | null } | null = null;
  if (formData.has("store_note")) {
    const note = String(formData.get("store_note") ?? "").replace(/\s+/g, " ").trim();
    if (note.length > 180) return { error: "Keep the store note under 180 characters." };
    storeNote = { store_note: note || null };
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      display_name: displayName,
      headline: String(formData.get("headline") ?? "").trim() || null,
      bio: bio || null,
      location: String(formData.get("location") ?? "").trim() || null,
      links,
      ...(place ?? {}),
      ...(offerFloor ?? {}),
      ...(storeNote ?? {}),
      ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
    })
    .eq("id", user.id);

  if (error) return { error: error.message };

  if (avatarUrl) {
    await finalizeMediaUrls(supabase, [avatarUrl]);
    if (previousAvatarUrl && previousAvatarUrl !== avatarUrl) {
      await deleteMediaIfUnreferenced(previousAvatarUrl, false, user.id);
    }
  }

  // Identity fields (display name, headline) are the account-search
  // projection — resync. Location/bio changes are indexed nowhere (§22).
  revalidatePath("/profile");
  revalidatePath("/settings");

  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.username) revalidatePath(`/u/${profile.username}`);

  return { ok: "Sheet saved." };
}

/**
 * Account deletion. Orders are anonymised rather than cascaded (migration 0007),
 * so the counterparty keeps their history — before that change this would have
 * failed on a foreign-key violation for anyone who had ever traded.
 */
export async function deleteAccount(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();

  const confirmation = String(formData.get("confirm") ?? "").trim();
  if (confirmation !== "DELETE") {
    return { error: 'Type DELETE to confirm.' };
  }
  // N41: typing DELETE proves nothing about who is at the session. The
  // password typed now, or a Google sign-in moments ago, is checked
  // server-side before the request is made; request_account_deletion()
  // refuses a token without a sign-in in the last ten minutes on its own,
  // so calling the RPC directly with an old token gets nowhere either.
  const identity = await confirmIdentity(supabase, user, String(formData.get("current_password") ?? ""));
  if (!identity.ok) return { error: identity.error, reauth: identity.reauth };

  const { data, error } = await supabase.rpc("request_account_deletion");
  if (error) {
    // N49: the database's wording stays in telemetry.
    // The database checks the same freshness itself (20261107200450), so a
    // token that went stale between the two checks is asked again too.
    if (error.code === "42501" && /recent sign-in required/i.test(error.message ?? "")) {
      const reauth = signsInWithPassword(user.app_metadata) ? "password" : "oauth";
      return {
        error: reauth === "password" ? "Enter your password to confirm it's you." : "Confirm it's you with Google first, then try again.",
        reauth,
      };
    }
    // N39: a suspension no longer stops a deletion request; only one
    // already underway does (20261107220400).
    if (error.code === "42501" && /suspended/i.test(error.message ?? "")) {
      return { error: "Your account's deletion is already underway." };
    }
    reportError("[settings] account deletion request failed", { userId: user.id, error });
    return { error: "Couldn't request deletion. Nothing was changed — try again." };
  }
  const result = data as unknown as { outcome?: string; job_id?: string; message?: string };
  if (result.outcome !== "cleanup_pending" || !result.job_id) {
    return { error: result.message ?? "Deletion needs review before cleanup can begin." };
  }
  // Revoke refresh sessions immediately; the database tombstone also blocks
  // direct writes with already-issued access tokens until their expiry.
  await supabase.auth.signOut({ scope: "global" });
  redirect(`/login?deletion=requested&reference=${result.job_id}`);
}
