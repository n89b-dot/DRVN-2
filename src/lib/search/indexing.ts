import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { vehicleLabel } from "@/lib/vehicles/label";

import { enqueueSearch } from "./enqueue";
import {
  OBJECT_COLLECTIONS,
  type CarSearchDocument,
  type ProfileSearchDocument,
  type VehicleFilterFields,
} from "./object-collections";
import { typesenseConfigured, typesenseDelete, typesenseUpsert } from "./typesense";

/**
 * Index lifecycle for cars and members (brief §28) — the same doctrine as
 * syncListingToSearch: durable queue delivery, no-op
 * without an engine, retry on query or delivery failure, and delete-on-
 * ineligibility so the index only ever holds public material. Full rebuilds:
 * scripts/reindex-explore.mjs.
 *
 * Call sites:
 *   syncCarToSearch      car created / edited / visibility toggled / mods
 *                        changed.
 *   syncProfileToSearch  username, display name or headline changed;
 *                        suspension state changes.
 *
 * Posts are no longer indexed (December 2026): only Explore's search read
 * their documents, and Explore is gone. `indexUpdateNow` stays because the
 * database's search queue can still hand the worker a post until the post
 * tables are dropped; it removes that post's document and writes nothing.
 */
export async function indexCarNow(carId: string, assertLease: () => Promise<void> = async () => {}): Promise<void> {
  if (!typesenseConfigured()) return;
  const admin = createAdminClient();
  const { data: car } = await admin
    .from("cars")
    .select("id, owner_id, make, model, year, tags, about, is_public, created_at, catalog_make_id, catalog_model_id")
    .eq("id", carId)
    .maybeSingle().throwOnError();
  if (!car) {
    await assertLease();
    await typesenseDelete(OBJECT_COLLECTIONS.car, carId);
    return;
  }
  const owner = await admin.from("profiles").select("suspended_at").eq("id", car.owner_id).maybeSingle().throwOnError();
  if (!car.is_public || !owner.data || owner.data.suspended_at) {
    // Ineligible car: remove it.
    await assertLease();
    await typesenseDelete(OBJECT_COLLECTIONS.car, carId);
    return;
  }

  const mods: { brand: string | null; product: string | null; part_number: string | null }[] = [];
  let cursor: string | undefined;
  for (;;) {
    await assertLease();
    // Removed parts leave the index with the car: a build should not keep
    // matching a part it no longer has. They stay readable on the build
    // sheet under "came off this car" (see 20260919171500 for the SQL lane).
    let query = admin.from("mod_items").select("id, brand, product, part_number")
      .eq("car_id", carId).eq("status", "installed").order("id").limit(500);
    if (cursor) query = query.gt("id", cursor);
    const { data } = await query.throwOnError();
    const page = data ?? [];
    mods.push(...page);
    if (page.length < 500) break;
    cursor = page[page.length - 1].id;
  }

  const doc: CarSearchDocument = {
    id: car.id,
    vehicle: vehicleLabel({
      year: car.year ?? undefined,
      make: car.make ?? undefined,
      model: car.model ?? undefined,
    }),
    tags: car.tags ?? [],
    about: car.about ?? "",
    mods: (mods ?? [])
      .map((m) => [m.brand, m.product, m.part_number].filter(Boolean).join(" "))
      .filter(Boolean)
      .join(" "),
    created_at_unix: Math.floor(new Date(car.created_at).getTime() / 1000),
    ...vehicleFilterFields(car),
  };
  await assertLease();
  await typesenseUpsert(OBJECT_COLLECTIONS.car, doc);
}

/** A queued post: take its document out of the index. Nothing is read from
 *  the post tables and nothing is written. */
export async function indexUpdateNow(postId: string, assertLease: () => Promise<void> = async () => {}): Promise<void> {
  if (!typesenseConfigured()) return;
  await assertLease();
  await typesenseDelete(OBJECT_COLLECTIONS.update, postId);
}

export async function indexProfileNow(profileId: string, assertLease: () => Promise<void> = async () => {}): Promise<void> {
  if (!typesenseConfigured()) return;
  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("id, username, display_name, headline, suspended_at, created_at")
    .eq("id", profileId)
    .maybeSingle().throwOnError();
  if (!profile || profile.suspended_at || (!profile.username && !profile.display_name)) {
    await assertLease();
    await typesenseDelete(OBJECT_COLLECTIONS.profile, profileId);
    return;
  }
  const doc: ProfileSearchDocument = {
    id: profile.id,
    username: profile.username ?? "",
    display_name: profile.display_name ?? "",
    headline: profile.headline ?? "",
    created_at_unix: Math.floor(new Date(profile.created_at).getTime() / 1000),
  };
  await assertLease();
  await typesenseUpsert(OBJECT_COLLECTIONS.profile, doc);
}

/** The car's identity as the engine stores it. */
function vehicleFilterFields(car: { make: string | null; model: string | null; year: number | null; catalog_make_id: number | null; catalog_model_id: number | null }): VehicleFilterFields {
  return {
    make_key: (car.make ?? "").toLowerCase(),
    model_key: (car.model ?? "").toLowerCase(),
    catalog_make_id: car.catalog_make_id,
    catalog_model_id: car.catalog_model_id,
    year: car.year,
  };
}

export function syncCarToSearch(id: string) { return enqueueSearch("car", id); }
export function syncProfileToSearch(id: string) { return enqueueSearch("profile", id); }
