import "server-only";
import { revalidateTag } from "next/cache";
import { cache } from "react";

import type { CatalogMake } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPublicClient } from "@/lib/supabase/public";

import { namedCar, searchCars, type CarMatch, type SearchModel } from "./search";

// Catalog names are public reference data, with no cookies or user-specific
// visibility. Revalidate every five minutes; purchasing still checks live data.
// Not cached on the isolated e2e stack: specs insert their own makes and
// models at runtime, and whichever spec touched the picker first froze an
// empty catalogue for the next five minutes of the run.
const CATALOG_REVALIDATE_SECONDS = process.env.E2E_TEST_PROJECT_REF === "local-drvn-remediation" ? 0 : 300;
const CATALOG_TAG = "vehicle-catalog";
const catalogClient = () => createPublicClient({ maxAge: CATALOG_REVALIDATE_SECONDS, tags: [CATALOG_TAG] });

/**
 * How long a copy of the picker's list may be used without asking again: once
 * in each server's memory, and once in the CDN and the browser together (a
 * browser counts the time the CDN already held it). So a car staff add is in
 * everyone's picker within a minute. Asking again is cheap: memory refills
 * from the shared copy, not the database.
 */
const LIST_SECONDS = Math.min(30, CATALOG_REVALIDATE_SECONDS);
export const CAR_LIST_CACHE = { "Cache-Control": `public, max-age=${LIST_SECONDS}, s-maxage=${LIST_SECONDS}` };

/**
 * The DRVN-owned vehicle catalog (0041) — reads for the Add Car picker.
 * Ranking rule everywhere: known popularity first (decile 1 = most common),
 * unknown after, alphabetical inside a band — so a US/EU user sees Volkswagen
 * before Wiesmann without any per-user machinery.
 *
 * Sources behind the rows: the vPIC cache seed (0041) and the VehiclesDB
 * import (scripts/import-vehiclesdb.mjs, CC-BY 4.0 — attribution in
 * docs/site/vehicles.md). Display strings on cars stay frozen snapshots.
 */

export type CatalogMakeOption = Pick<CatalogMake, "id" | "name" | "popularity_decile" | "picker_order">;

export async function getCatalogMakes(): Promise<CatalogMakeOption[]> {
  const catalog = catalogClient();
  const { data, error } = await catalog
    .from("catalog_makes")
    .select("id, name, popularity_decile, picker_order")
    .order("popularity_decile", { ascending: true, nullsFirst: false })
    .order("name", { ascending: true })
    .limit(1000);
  if (error) throw new Error(`Vehicle catalog unavailable: ${error.code}`);
  return data ?? [];
}

/** PostgREST answers at most this many rows at once (supabase/config.toml). */
const PAGE = 1000;

type CarIndex = {
  makes: Map<number, string>;
  /** The makes shown first, and their place. */
  popular: Map<number, number>;
  models: (SearchModel & { picker_order: number | null })[];
  readAt: number;
};
let carIndex: Promise<CarIndex> | null = null;

/** Call after changing the list: the next read of it, here or on any server, comes from the database. */
export function carListChanged(): void {
  carIndex = null;
  revalidateTag(CATALOG_TAG, { expire: 0 });
}

async function readCarIndex(): Promise<CarIndex> {
  const catalog = catalogClient();
  const models: CarIndex["models"] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await catalog
      .from("catalog_models")
      .select("id, make_id, name, aliases, popularity_decile, picker_order")
      .eq("hidden", false)
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Vehicle catalog unavailable: ${error.code}`);
    models.push(...(data ?? []));
    if ((data ?? []).length < PAGE) break;
  }
  const rows = await getCatalogMakes();
  return {
    makes: new Map(rows.map((make) => [make.id, make.name])),
    popular: new Map(rows.flatMap((make) => (make.picker_order ? [[make.id, make.picker_order] as const] : []))),
    models,
    readAt: Date.now(),
  };
}

/** Every make and model the picker offers (a hidden row is left out), kept in memory for a moment (LIST_SECONDS). */
async function getCarIndex(): Promise<CarIndex> {
  const held = carIndex ? await carIndex.catch(() => null) : null;
  if (held && Date.now() - held.readAt < LIST_SECONDS * 1000) return held;
  // A refresh that fails keeps the list already held: it rarely changes.
  carIndex = readCarIndex().catch((error: unknown) => {
    if (held) return held;
    throw error;
  });
  return carIndex;
}

export type PickerMake = { id: number; name: string; popular?: number };

/**
 * The makes the car picker offers: every make with a model to choose, A to Z,
 * the popular ones with their place. A make with no models is left out, since choosing it
 * would lead nowhere.
 */
export async function getPickerMakes(): Promise<PickerMake[]> {
  const { makes, models, popular } = await getCarIndex();
  const chosen = new Set(models.map((model) => model.make_id));
  return [...makes]
    .filter(([id]) => chosen.has(id))
    .map(([id, name]) => ({ id, name, ...(popular.has(id) && { popular: popular.get(id) }) }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/** One make's models for the picker, the popular ones with their place. */
export async function getPickerModels(makeId: number): Promise<{ id: number; name: string; aliases: string[] | null; popular?: number }[]> {
  const { makes, models } = await getCarIndex();
  if (!makes.has(makeId)) return [];
  const own = models.filter((model) => model.make_id === makeId);
  return own.map(({ id, name, aliases, picker_order }) => ({ id, name, aliases: aliases ?? null, ...(picker_order && { popular: picker_order }) }));
}

/** Models across every make that match what was typed, and a year typed with it. */
export async function findCatalogCars(query: string): Promise<{ cars: CarMatch[]; year: number | null }> {
  const { makes, models } = await getCarIndex();
  return searchCars(makes, models, query);
}

/** The listed car a make and model name exactly, or the make alone (what a VIN says). */
export async function findNamedCar(make: string, model: string | null) {
  const { makes, models } = await getCarIndex();
  return namedCar(makes, models, make, model);
}

/**
 * The listed car that words typed by hand name exactly, model and all: one the
 * picker offers, or one it leaves out for not being a US car (`outside_us`),
 * which its owner can only type. Null when the words name no model of the
 * list, and when the rows left out can't be read: the car is then saved as
 * typed, and staff see it.
 */
export async function findTypedCar(make: string, model: string): Promise<CarMatch | null> {
  const { makes, models } = await getCarIndex();
  const whole = (car: ReturnType<typeof namedCar>): CarMatch | null =>
    car && car.modelId !== null && car.model !== null ? { makeId: car.makeId, make: car.make, modelId: car.modelId, model: car.model } : null;
  const shown = namedCar(makes, models, make, model);
  if (!shown || !model.trim()) return null;
  if (shown.modelId !== null) return whole(shown);
  const { data, error } = await catalogClient()
    .from("catalog_models")
    .select("id, make_id, name, aliases")
    .eq("make_id", shown.makeId)
    .eq("outside_us", true)
    .limit(PAGE);
  return error ? null : whole(namedCar(makes, data ?? [], make, model));
}

/**
 * Case-insensitive catalog match for a listing importer's words: when they
 * name a catalog vehicle, its ids; when they don't, nulls.
 */
export async function matchCatalogByName(
  make: string,
  model: string | null,
): Promise<{ makeId: number | null; modelId: number | null }> {
  // ilike with wildcards escaped = case-insensitive exact match.
  const exact = (value: string) =>
    value.trim().replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
  const admin = createAdminClient();
  const { data: makeRow } = await admin
    .from("catalog_makes")
    .select("id")
    .ilike("name", exact(make))
    .maybeSingle();
  if (!makeRow) return { makeId: null, modelId: null };
  if (!model?.trim()) return { makeId: makeRow.id, modelId: null };
  const { data: modelRow } = await admin
    .from("catalog_models")
    .select("id")
    .eq("make_id", makeRow.id)
    .ilike("name", exact(model))
    .maybeSingle();
  return { makeId: makeRow.id, modelId: modelRow?.id ?? null };
}

export type VehicleFilterSelection = {
  makeId: number;
  modelId: number | null;
  make: string;
  model: string | null;
  /** Display form — "Volkswagen Golf R" / "Volkswagen". */
  label: string;
};

/**
 * Resolve a `vehicle` URL param ("<makeId>" or "<makeId>-<modelId>") into
 * canonical catalog identity — the shared vocabulary for vehicle filtering on
 * Explore search and marketplace listings (brief §17). Returns null for
 * anything that doesn't name real catalog rows, so a mangled URL degrades to
 * "no vehicle filter" rather than an error.
 */
export const resolveVehicleFilter = cache(async function resolveVehicleFilter(
  param: string | null | undefined,
): Promise<VehicleFilterSelection | null> {
  if (!param || !/^\d{1,10}(-\d{1,10})?$/.test(param)) return null;
  const [makeStr, modelStr] = param.split("-");
  const makeId = Number(makeStr);
  const modelId = modelStr ? Number(modelStr) : null;
  const catalog = catalogClient();
  const [{ data: make }, { data: model }] = await Promise.all([
    catalog.from("catalog_makes").select("id, name").eq("id", makeId).maybeSingle(),
    modelId
      ? catalog.from("catalog_models").select("id, make_id, name").eq("id", modelId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!make) return null;
  if (modelId && (!model || model.make_id !== make.id)) return null;
  return {
    makeId: make.id,
    modelId: model?.id ?? null,
    make: make.name,
    model: model?.name ?? null,
    label: model ? `${make.name} ${model.name}` : make.name,
  };
});

/** Resolve one make + model pair by id, for validating a picker submission. */
export async function resolveCatalogSelection(
  makeId: number,
  modelId: number,
): Promise<{ make: string; model: string } | null> {
  const admin = createAdminClient();
  const [{ data: make }, { data: model }] = await Promise.all([
    admin.from("catalog_makes").select("id, name").eq("id", makeId).maybeSingle(),
    admin.from("catalog_models").select("id, make_id, name").eq("id", modelId).maybeSingle(),
  ]);
  if (!make || !model || model.make_id !== make.id) return null;
  return { make: make.name, model: model.name };
}
