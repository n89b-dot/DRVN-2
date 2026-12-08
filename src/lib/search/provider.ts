import "server-only";

import { ObjectPostgresProvider } from "./postgres";
import { ObjectTypesenseProvider } from "./object-collections";
import { typesenseConfigured } from "./typesense";

/**
 * The search seam for everything that is not a part — the marketplace's
 * provider doctrine (src/lib/marketplace/search/provider.ts) extended to
 * cars and members. PostgreSQL is canonical truth; a provider only ever
 * produces a ranked candidate id set per DOMAIN, which the caller (the
 * suggestions route) then filters, re-checks for visibility and hydrates.
 * Domains rank independently on purpose: one relevance score cannot honestly
 * compare a person and a car (brief §9). The `update` domain is posts:
 * nothing searches it now, and it stays in the list only until the
 * database's search queue stops naming posts.
 *
 * Contract per domain: ranked ids ([] = genuinely nothing), or null = "this
 * provider can't answer" → the caller falls through to its own ilike lane.
 */

export type ObjectSearchDomain = "car" | "update" | "profile";

export interface ObjectSearchProvider {
  readonly name: string;
  searchIds(
    domain: ObjectSearchDomain,
    rawQuery: string,
    opts?: { limit?: number }
  ): Promise<string[] | null>;
}

export function getObjectSearchProvider(): ObjectSearchProvider {
  if (typesenseConfigured()) {
    return new ObjectTypesenseProvider(new ObjectPostgresProvider());
  }
  return new ObjectPostgresProvider();
}
