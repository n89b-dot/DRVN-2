import { KEPT_MOST, memberKeys } from "@/lib/kept-listing";

import type { GalleryImage, SellFormInitialValues } from "./sell-form";

/**
 * The copy of an unfinished listing kept in this browser (Tuner 6.3e), so
 * closing the tab before Save draft loses nothing.
 *
 *  - Kept under the member's own id: another member signing in on the same
 *    browser never sees it, and signing out clears it (the sign-in page,
 *    reached by signing out, forgets every copy).
 *  - One copy per starting place (a plain new listing, or a page begun from a
 *    part, a car or the agent), at most five, the oldest dropped first. A page
 *    begun somewhere picks up only its own; a plain new listing picks up the
 *    newest. Work in one place never removes another's.
 *  - Cleared once that listing is saved or published, dropped after 14 days.
 *  - Only the fields below are kept. The lowest offer is private (O-3) and is
 *    never written here; the copy only remembers that one was typed, so the
 *    form can ask for it again. The disclosure tick is the seller's word, given
 *    at the moment of saving, so it is asked again too. The offer agent and
 *    import links are not kept.
 *  - Never on the edit page, where the saved listing is the truth, nor on an
 *    import's review, which the import itself keeps for 48 hours.
 *  - Photos are uploads the server sweeps 48 hours after they were made unless
 *    a listing saved them (`/api/jobs/media-gc`). The server says which are
 *    still there (`pickUpPhotos`), and only those come back. When it can't
 *    say (a failed request or read), the photos stay in the copy and the form
 *    says they couldn't be loaded, with Try again: a failed read is never told
 *    as photos gone.
 */

export const KEPT_VERSION = 1;
export const KEPT_FOR_MS = 14 * 24 * 60 * 60 * 1000;
/** An upload the server still holds, with two hours left to save it: the
 *  sweep takes unsaved uploads at 48 hours. */
export const PHOTO_KEPT_MS = 46 * 60 * 60 * 1000;
export { keptKey } from "@/lib/kept-listing";

/** The fields a copy keeps, by the names the form posts. */
const KEPT_FIELDS = new Set([
  "title",
  "category",
  "subcategory",
  "condition",
  "brand",
  "part_number",
  "part_miles",
  "part_miles_unit",
  "alt_part_numbers",
  "grade",
  "description",
  "source_car_id",
  "fitments",
  "compatibility_notes",
  "price",
  "shipping_mode",
  "shipping",
  "weight_oz",
  "length_in",
  "width_in",
  "height_in",
  "location",
  "allows_collection",
  "mod_item_id",
]);
const CHECKLIST = /^chk_[a-z0-9_]{1,40}$/;
const MAX_VALUE = 20_000;

export type KeptCopy = {
  v: typeof KEPT_VERSION;
  savedAt: number;
  /** Which page began it: "" for a plain new listing, `mod:<id>`, `car:<id>` or `agent:<id>`. */
  seed: string;
  fields: Record<string, string>;
  photos: GalleryImage[];
  /** A lowest offer was typed (its amount is not kept). */
  hadFloor: boolean;
};

export function keptFields(formData: FormData): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [name, value] of formData.entries()) {
    if (typeof value !== "string" || value.length > MAX_VALUE) continue;
    if (KEPT_FIELDS.has(name) || CHECKLIST.test(name)) fields[name] = value;
  }
  return fields;
}

/** Defaults the form starts with: a copy holding only these is not work. */
const UNTOUCHED: Record<string, string> = {
  condition: "used",
  part_miles_unit: "mi",
  shipping_mode: "flat",
  shipping: "0.00",
  fitments: "[]",
};

/** Something the member did: a field changed from where it started, or a photo. */
export function hasWork(copy: Pick<KeptCopy, "fields" | "photos" | "hadFloor">, startedWith: Record<string, string> = {}): boolean {
  if (copy.photos.length > 0 || copy.hadFloor) return true;
  return Object.entries(copy.fields).some(([name, value]) => {
    const start = startedWith[name] ?? UNTOUCHED[name] ?? "";
    return value.trim() !== start.trim();
  });
}

export function makeCopy(input: {
  formData: FormData;
  photos: GalleryImage[];
  hadFloor: boolean;
  seed: string;
  now: number;
}): KeptCopy {
  return {
    v: KEPT_VERSION,
    savedAt: input.now,
    seed: input.seed,
    fields: keptFields(input.formData),
    photos: input.photos.map((photo) => ({
      url: photo.url,
      alt: photo.alt ?? null,
      ...(photo.width != null && photo.height != null ? { width: photo.width, height: photo.height } : {}),
    })),
    hadFloor: input.hadFloor,
  };
}

function isPhoto(value: unknown): value is GalleryImage {
  if (!value || typeof value !== "object") return false;
  const photo = value as Record<string, unknown>;
  return typeof photo.url === "string" && (photo.alt === null || photo.alt === undefined || typeof photo.alt === "string");
}

/** A stored copy read back, or null when it is missing, not ours, malformed or past 14 days. */
export function readCopy(raw: string | null, now: number): KeptCopy | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const copy = parsed as Partial<KeptCopy>;
  if (copy.v !== KEPT_VERSION || typeof copy.savedAt !== "number" || typeof copy.seed !== "string") return null;
  if (now - copy.savedAt > KEPT_FOR_MS || copy.savedAt > now + 60_000) return null;
  if (!copy.fields || typeof copy.fields !== "object" || !Array.isArray(copy.photos)) return null;
  const fields: Record<string, string> = {};
  for (const [name, value] of Object.entries(copy.fields)) {
    if (typeof value === "string" && (KEPT_FIELDS.has(name) || CHECKLIST.test(name))) fields[name] = value.slice(0, MAX_VALUE);
  }
  return {
    v: KEPT_VERSION,
    savedAt: copy.savedAt,
    seed: copy.seed,
    fields,
    photos: copy.photos.filter(isPhoto).slice(0, 12),
    hadFloor: copy.hadFloor === true,
  };
}

/** The member's newest readable copy with work in it, and its key (a plain new
 *  listing picks this up). Copies that can't be read or are past 14 days go. */
export function newestCopy(storage: Pick<Storage, "length" | "key" | "getItem" | "removeItem">, userId: string, now: number): { key: string; copy: KeptCopy } | null {
  let newest: { key: string; copy: KeptCopy } | null = null;
  for (const key of memberKeys(storage, userId)) {
    const raw = storage.getItem(key);
    const copy = readCopy(raw, now);
    if (!copy) {
      storage.removeItem(key);
      continue;
    }
    if (hasWork(copy) && (!newest || copy.savedAt > newest.copy.savedAt)) newest = { key, copy };
  }
  return newest;
}

/** Where new work begun on this page is kept: the page's own key, unless it
 *  holds another unfinished listing the member hasn't been shown here (a plain
 *  page that picked up a newer copy, then Start again). Then a key of its own,
 *  so that listing is never overwritten or removed. */
export function freshKey(storage: Pick<Storage, "getItem">, ownKey: string, now: number, startedWith: Record<string, string> = {}): string {
  const there = readCopy(storage.getItem(ownKey), now);
  if (!there || !hasWork(there, startedWith)) return ownKey;
  return `${ownKey}-${now.toString(36)}`;
}

/** Writes a copy under its key, making room first: a member keeps at most
 *  KEPT_MOST, and the oldest of the others goes. */
export function keepCopy(storage: Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">, userId: string, key: string, copy: KeptCopy): void {
  const others = memberKeys(storage, userId).filter((other) => other !== key);
  if (others.length >= KEPT_MOST) {
    const age = (other: string) => readCopy(storage.getItem(other), copy.savedAt)?.savedAt ?? 0;
    const oldestFirst = others.map((other) => ({ other, at: age(other) })).sort((a, b) => a.at - b.at);
    for (const { other } of oldestFirst.slice(0, others.length - KEPT_MOST + 1)) storage.removeItem(other);
  }
  storage.setItem(key, JSON.stringify(copy));
}

/** A page begun from somewhere picks up only its own copy; a plain new listing picks up any. */
export function copyFits(copy: KeptCopy, seed: string): boolean {
  return seed === "" || copy.seed === seed;
}

function fitmentRows(raw: string | undefined): SellFormInitialValues["fitment"] {
  if (!raw) return undefined;
  try {
    const rows = JSON.parse(raw);
    if (!Array.isArray(rows)) return undefined;
    return rows
      .filter((row) => row && typeof row.make === "string" && typeof row.model === "string")
      .map((row) => ({
        make: row.make,
        model: row.model,
        year_start: typeof row.year_start === "number" ? row.year_start : null,
        year_end: typeof row.year_end === "number" ? row.year_end : null,
        ...(typeof row.catalog_make_id === "number" && typeof row.catalog_model_id === "number"
          ? { catalog_make_id: row.catalog_make_id, catalog_model_id: row.catalog_model_id }
          : {}),
      }));
  } catch {
    return undefined;
  }
}

/** The copy as the values a new form starts from. */
export function fromCopy(copy: KeptCopy, photos: GalleryImage[], seeded?: SellFormInitialValues): SellFormInitialValues {
  const f = copy.fields;
  const text = (name: string) => (f[name] === undefined ? undefined : f[name]);
  const checklist: Record<string, string> = {};
  for (const [name, value] of Object.entries(f)) if (CHECKLIST.test(name)) checklist[name.slice(4)] = value;
  return {
    ...seeded,
    origin: seeded?.origin ?? "garage",
    kept: true,
    carId: text("source_car_id") ?? seeded?.carId,
    title: text("title"),
    category: text("category"),
    subcategory: text("subcategory"),
    condition: text("condition"),
    brand: text("brand"),
    partNumber: text("part_number"),
    partMiles: text("part_miles"),
    partMilesUnit: text("part_miles_unit"),
    altPartNumbers: text("alt_part_numbers"),
    grade: text("grade"),
    checklist,
    description: text("description"),
    fitment: fitmentRows(text("fitments")) ?? seeded?.fitment,
    compatibilityNotes: text("compatibility_notes"),
    price: text("price"),
    shippingMode: text("shipping_mode"),
    shipping: text("shipping"),
    weightOz: text("weight_oz"),
    lengthIn: text("length_in"),
    widthIn: text("width_in"),
    heightIn: text("height_in"),
    location: text("location"),
    allowsCollection: f.allows_collection !== undefined,
    modItemId: text("mod_item_id") ?? seeded?.modItemId,
    images: photos,
  };
}

/** What the notice above a picked-up form says, beyond that it was picked up. */
export function keptNotes(copy: Pick<KeptCopy, "photos" | "hadFloor">, photosBack: number): string[] {
  const notes: string[] = [];
  const lost = photosLostNote(copy.photos.length, photosBack);
  if (lost) notes.push(lost);
  if (copy.hadFloor) notes.push("Your lowest offer is never kept on this device: type it again.");
  return notes;
}

/** Said once the server has checked and some kept photos are gone; null when none are. */
export function photosLostNote(kept: number, back: number): string | null {
  const lost = kept - back;
  if (lost <= 0) return null;
  return lost === kept
    ? `Your ${lost === 1 ? "photo wasn't" : `${lost} photos weren't`} kept: photos not saved in a listing are cleared after two days. Add ${lost === 1 ? "it" : "them"} again.`
    : `${lost} of your photos ${lost === 1 ? "wasn't" : "weren't"} kept: photos not saved in a listing are cleared after two days. Add ${lost === 1 ? "it" : "them"} again.`;
}

/** Said when the server couldn't say which photos are still there. */
export function photosUnreadNote(count: number): string {
  return `${count === 1 ? "Your photo" : `Your ${count} photos`} couldn't be loaded just now. ${count === 1 ? "It's" : "They're"} still kept on this device.`;
}

/** "a minute ago", "3 hours ago", "2 days ago". */
export function agoSaid(then: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - then) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/**
 * The address a save's redirect goes to, or null when the error is not a
 * redirect. createListing redirects to the new listing on every success, so a
 * redirect to `/listings/…` is a save that went through, and the copy goes.
 */
export function savedListingRedirect(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("digest" in error)) return false;
  const digest = (error as { digest?: unknown }).digest;
  if (typeof digest !== "string") return false;
  const [kind, , target] = digest.split(";");
  return kind === "NEXT_REDIRECT" && typeof target === "string" && target.startsWith("/listings/");
}

/**
 * Which of a copy's photos the server still holds: the member's own upload,
 * not yet saved in a listing, made under 46 hours ago (the sweep takes it at
 * 48). A row the sweep took is gone from the ledger, and so is its file.
 */
export function stillHeld(
  rows: readonly { url: string; created_at: string | null; consumed_at: string | null }[],
  now: number,
): Set<string> {
  const held = new Set<string>();
  for (const row of rows) {
    if (row.consumed_at !== null || !row.created_at) continue;
    const made = Date.parse(row.created_at);
    if (Number.isFinite(made) && now - made < PHOTO_KEPT_MS) held.add(row.url);
  }
  return held;
}

/** The fields a page's own seed fills in: a copy holding only these is not work. */
export function seedFields(seed: SellFormInitialValues | undefined): Record<string, string> {
  if (!seed) return {};
  const fields: Record<string, string | undefined> = {
    title: seed.title,
    category: seed.category,
    subcategory: seed.subcategory,
    condition: seed.condition,
    brand: seed.brand,
    part_number: seed.partNumber,
    source_car_id: seed.carId,
    mod_item_id: seed.modItemId,
    description: seed.description,
    price: seed.price,
    shipping: seed.shipping,
    location: seed.location,
    compatibility_notes: seed.compatibilityNotes,
    fitments: seed.fitment ? JSON.stringify(seed.fitment) : undefined,
  };
  return Object.fromEntries(Object.entries(fields).filter((entry): entry is [string, string] => entry[1] !== undefined));
}
