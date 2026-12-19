import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";
import { reportError } from "@/lib/monitoring";
import { createPublicClient } from "@/lib/supabase/public";
import { PUBLIC_MAX_AGE } from "@/lib/supabase/public-cache";

import type { KindsPresent } from "./rules";

/**
 * Which categories and part types have a part, for what is chosen: Home's
 * bar dims the rest (PRD H-15). Migration 20261228090000 has the reads.
 *
 * - All parts: the shop's own answer, one shared copy for everyone, at most
 *   a minute old and cleared when a part is listed. It counts a member's own
 *   parts, which the wall leaves out, so a category with only theirs is lit.
 * - Following: what the sellers followed have.
 * - One car: what its model's newest fit rows show. The walk is asked only
 *   about kinds the shop has, so it can stop once it has seen them all; one
 *   that stops at its cap dims only what the whole shop has none of.
 *
 * A kind is dimmed only when it is known to be empty. Not known (a failed or
 * slow read, a database without the reads, a car the catalogue does not
 * know, nobody followed) is null, and every kind is lit. It never throws,
 * and nothing waits for it: the wall is drawn and the bar hears after.
 */

/** Every kind the bar offers, as the reads name them: 'category/type', and
 *  'category/' for the category whatever the type. */
export const HOME_KINDS: readonly string[] = CATEGORIES.flatMap((category) => [
  `${category.slug}/`,
  ...category.subcategories.map((sub) => `${category.slug}/${sub.slug}`),
]);

/** Past this the bar stays lit: an answer that late would dim what the
 *  member is already reaching for, and would hold the page's stream open. */
const KINDS_WAIT_MS = 2000;

export type KindsAsked = {
  whose: "all" | "following" | "car";
  followed: readonly string[];
  /** The chosen car as the catalogue knows it; null when it does not. */
  car: { make: number; model: number; year: number | null } | null;
};

function present(kinds: readonly string[]): KindsPresent {
  return {
    kinds: kinds.filter((kind) => kind.endsWith("/")).map((kind) => kind.slice(0, -1)),
    subs: kinds.filter((kind) => !kind.endsWith("/")),
  };
}

export async function readKindsPresent(supabase: SupabaseClient<Database>, asked: KindsAsked): Promise<KindsPresent> {
  const signal = AbortSignal.timeout(KINDS_WAIT_MS);
  const kinds = [...HOME_KINDS];
  try {
    if (asked.whose === "following") {
      if (!asked.followed.length) return null;
      const { data, error } = await supabase.rpc("home_seller_kinds", { p_sellers: [...asked.followed] }).abortSignal(signal);
      return error ? unknown(error) : present(data);
    }
    if (asked.whose === "car" && !asked.car) return null;
    const shop = await createPublicClient({ maxAge: PUBLIC_MAX_AGE.commerce, kinds: ["listings"] })
      .rpc("home_shop_kinds", { p_kinds: kinds })
      .abortSignal(signal);
    if (shop.error) return unknown(shop.error);
    if (!asked.car || !shop.data.length) return present(shop.data);
    const { data, error } = await supabase
      .rpc("home_car_kinds", { p_kinds: shop.data, p_make: asked.car.make, p_model: asked.car.model, p_year: asked.car.year ?? 0 })
      .abortSignal(signal);
    if (error) return unknown(error);
    return present(data[0]?.complete ? data[0].kinds : shop.data);
  } catch (error) {
    return unknown(error);
  }
}

/** Not known: every kind stays lit. PGRST202 is a database without the read yet. */
function unknown(error: unknown): null {
  if ((error as { code?: string } | null)?.code !== "PGRST202") reportError("[home] kinds with a part failed", error);
  return null;
}

/** A part on the wall is proof of its kind, whatever a copy a minute old says. */
export function withKindsOf(known: KindsPresent, cards: readonly { category?: string | null; subcategory?: string | null }[]): KindsPresent {
  if (!known) return null;
  const kinds = new Set(known.kinds);
  const subs = new Set(known.subs);
  for (const { category, subcategory } of cards) {
    if (!category) continue;
    kinds.add(category);
    if (subcategory) subs.add(`${category}/${subcategory}`);
  }
  return { kinds: [...kinds], subs: [...subs] };
}
