import "server-only";

import { reportError } from "@/lib/monitoring";
import { typesenseRequest } from "./typesense";

import type { ObjectSearchDomain, ObjectSearchProvider } from "./provider";

/**
 * Optional Typesense projections for cars and members — one collection
 * per domain so each ranks within itself (brief §27). Only material that is
 * public at index time is ever written (indexing.ts deletes on privacy),
 * and the coordinator still re-checks visibility on hydration,
 * so a stale index can degrade ranking but can never leak.
 *
 * The `update` collection held posts for Explore's search. Nothing writes
 * to it or searches it now; it is kept, with its place in the domain list,
 * until the database's search queue stops naming posts (the post tables are
 * dropped in a later step), so a queued post can still be removed from it.
 *
 * PostgreSQL remains canonical: every human query unions the Postgres
 * answer in behind the engine's hits (not-yet-indexed objects stay
 * findable), and any engine failure falls back entirely.
 */

export const OBJECT_COLLECTIONS: Record<ObjectSearchDomain, string> = {
  car: "drvn-cars",
  update: "drvn-updates",
  profile: "drvn-profiles",
};

export type CarSearchDocument = {
  id: string;
  vehicle: string;
  tags: string[];
  about: string;
  mods: string;
  created_at_unix: number;
} & VehicleFilterFields;

/** The car's identity, for a vehicle or year filter inside the engine
 *  (catalogue ids, or make and model by name, case-insensitive). */
export type VehicleFilterFields = {
  make_key?: string;
  model_key?: string;
  catalog_make_id?: number | null;
  catalog_model_id?: number | null;
  year?: number | null;
};

export type ProfileSearchDocument = {
  id: string;
  username: string;
  display_name: string;
  headline: string;
  created_at_unix: number;
};

/**
 * Fields a collection once required and no longer has. A collection made by
 * an older schema keeps them until they are dropped, and would refuse a
 * document that leaves a required one out. Cars had a name until 28 Nov 2026.
 */
export const OBJECT_RETIRED_FIELDS: Record<string, string[]> = {
  [OBJECT_COLLECTIONS.car]: ["name"],
};

export const OBJECT_COLLECTION_SCHEMAS = [
  {
    name: OBJECT_COLLECTIONS.car,
    fields: [
      { name: "vehicle", type: "string" },
      { name: "tags", type: "string[]" },
      { name: "about", type: "string" },
      { name: "mods", type: "string" },
      { name: "created_at_unix", type: "int64" },
      { name: "make_key", type: "string", optional: true },
      { name: "model_key", type: "string", optional: true },
      { name: "catalog_make_id", type: "int64", optional: true },
      { name: "catalog_model_id", type: "int64", optional: true },
      { name: "year", type: "int32", optional: true },
    ],
    default_sorting_field: "created_at_unix",
  },
  {
    name: OBJECT_COLLECTIONS.update,
    fields: [
      { name: "title", type: "string" },
      { name: "intro", type: "string" },
      { name: "body_text", type: "string" },
      { name: "vehicle", type: "string" },
      { name: "published_at_unix", type: "int64" },
      { name: "make_key", type: "string", optional: true },
      { name: "model_key", type: "string", optional: true },
      { name: "catalog_make_id", type: "int64", optional: true },
      { name: "catalog_model_id", type: "int64", optional: true },
      { name: "year", type: "int32", optional: true },
    ],
    default_sorting_field: "published_at_unix",
  },
  {
    name: OBJECT_COLLECTIONS.profile,
    fields: [
      { name: "username", type: "string" },
      { name: "display_name", type: "string" },
      { name: "headline", type: "string" },
      { name: "created_at_unix", type: "int64" },
    ],
    default_sorting_field: "created_at_unix",
  },
];

const SEARCH_PARAMS: Record<ObjectSearchDomain, { query_by: string; query_by_weights: string }> = {
  car: { query_by: "vehicle,tags,mods,about", query_by_weights: "5,3,2,1" },
  update: { query_by: "title,vehicle,intro,body_text", query_by_weights: "5,4,3,2" },
  profile: { query_by: "username,display_name,headline", query_by_weights: "5,5,2" },
};

export class ObjectTypesenseProvider implements ObjectSearchProvider {
  readonly name = "typesense";

  constructor(private readonly fallback: ObjectSearchProvider) {}

  async searchIds(
    domain: ObjectSearchDomain,
    rawQuery: string,
    opts: { limit?: number } = {}
  ): Promise<string[] | null> {
    const term = rawQuery.replace(/[,()]/g, " ").trim();
    if (!term) return [];
    try {
      const params = new URLSearchParams({
        q: term,
        ...SEARCH_PARAMS[domain],
        per_page: String(Math.min(opts.limit ?? 250, 250)),
        include_fields: "id",
      });
      const res = await typesenseRequest(
        `/collections/${OBJECT_COLLECTIONS[domain]}/documents/search?${params}`
      );
      const body = (await res.json()) as { hits?: { document: { id: string } }[] };
      // The engine's answer alone. Postgres' answer used to be unioned in
      // behind it so index lag never hid an object, but that ran the full
      // Postgres search on every query — the thing the engine is for — and
      // at millions of rows it timed out. The batched worker indexes within
      // minutes (migration 20261011130000).
      return (body.hits ?? []).map((hit) => hit.document.id);
    } catch (error) {
      reportError("[explore-search] typesense query failed — falling back", {
        domain,
        error: String(error),
      });
      return this.fallback.searchIds(domain, rawQuery, opts);
    }
  }
}
