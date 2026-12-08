import "server-only";
import { COLLECTION_SCHEMA } from "@/lib/marketplace/search/typesense";
import { reportError } from "@/lib/monitoring";
import { OBJECT_COLLECTION_SCHEMAS, OBJECT_RETIRED_COLLECTIONS, OBJECT_RETIRED_FIELDS } from "./object-collections";
import { typesenseHeaders } from "./typesense";

/**
 * Bootstrap missing collections without deleting a usable projection, and
 * add fields a newer schema declares to a collection made by an older one
 * (Typesense alters a collection in place; documents indexed before simply
 * lack the field until they are next indexed). A field the schema has
 * retired is dropped from a collection that still holds it, and a retired
 * collection is removed with everything in it.
 */
export async function ensureSearchCollections() {
  // A retired collection that will not go must not stop the kept ones being
  // indexed: the failure is reported and tried again on the next run.
  await Promise.all(OBJECT_RETIRED_COLLECTIONS.map(async (name) => {
    try {
      const response = await fetch(`${process.env.TYPESENSE_URL}/collections/${name}`, {
        method: "DELETE", headers: typesenseHeaders(), signal: AbortSignal.timeout(15000),
      });
      // 404: already gone, which is every run after the first.
      if (!response.ok && response.status !== 404) reportError("[search] retired collection could not be removed", { name, status: response.status });
    } catch (error) {
      reportError("[search] retired collection could not be removed", { name, error });
    }
  }));
  await Promise.all([COLLECTION_SCHEMA, ...OBJECT_COLLECTION_SCHEMAS].map(async (schema) => {
    const response = await fetch(`${process.env.TYPESENSE_URL}/collections`, {
      method: "POST", headers: typesenseHeaders(), body: JSON.stringify(schema), signal: AbortSignal.timeout(3000),
    });
    // Typesense's collection-create contract uses 409 for an existing name.
    if (response.ok) return;
    if (response.status !== 409) throw new Error(`Search collection unavailable: ${response.status}`);
    const existing = await fetch(`${process.env.TYPESENSE_URL}/collections/${schema.name}`, {
      headers: typesenseHeaders(), signal: AbortSignal.timeout(3000),
    });
    if (!existing.ok) throw new Error(`Search collection unavailable: ${existing.status}`);
    const have = new Set(((await existing.json()) as { fields?: { name: string }[] }).fields?.map((field) => field.name) ?? []);
    const missing = schema.fields.filter((field) => !have.has(field.name));
    const retired = (OBJECT_RETIRED_FIELDS[schema.name] ?? []).filter((name) => have.has(name)).map((name) => ({ name, drop: true }));
    if (!missing.length && !retired.length) return;
    const altered = await fetch(`${process.env.TYPESENSE_URL}/collections/${schema.name}`, {
      method: "PATCH", headers: typesenseHeaders(), body: JSON.stringify({ fields: [...retired, ...missing] }), signal: AbortSignal.timeout(60000),
    });
    if (!altered.ok) throw new Error(`Search collection could not be altered: ${altered.status}`);
  }));
}
