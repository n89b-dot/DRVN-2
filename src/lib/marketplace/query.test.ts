import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { COUNT_CAP, decodePosition, encodePosition, fetchListings, hydrateListingCards, listingRowsQuery, SEARCH_CAP } from "./query";
import { capture } from "@/lib/analytics";
import { reportError } from "@/lib/monitoring";
import { resolveVehicleFilter } from "@/lib/vehicles/catalog";

vi.mock("@/lib/analytics", () => ({ capture: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/vehicles/catalog", () => ({ resolveVehicleFilter: vi.fn() }));

const MISSING = { data: null, count: null, error: { code: "PGRST202", message: "Could not find the function" } };
const NEW_FUNCTIONS = ["marketplace_page", "marketplace_count", "listing_watch_counts", "seller_active_counts", "search_word_corrections", "listing_engagement_counts", "seller_review_summaries"];

/** A Supabase client whose RPCs answer per function. `response` is the
 *  original path's answer (marketplace_browse_rows / _search_browse_rows,
 *  read with .range()); `page` and `count` are marketplace_page's and
 *  marketplace_count's, awaited directly. Both are "not deployed" (PGRST202)
 *  unless given, so tests of the original path run through its fallback. */
function client(response: object, fresh: { page?: object; count?: object; corrections?: object; engagement?: object; reviews?: object } = {}) {
  const legacy = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), range: vi.fn().mockResolvedValue(response) };
  legacy.select.mockReturnValue(legacy);
  legacy.eq.mockReturnValue(legacy);
  legacy.order.mockReturnValue(legacy);
  const awaited = (value: object) => {
    const query = { select: vi.fn(), order: vi.fn(), then: (resolve: (v: object) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(value).then(resolve, reject) };
    query.select.mockReturnValue(query);
    query.order.mockReturnValue(query);
    return query;
  };
  // Card hydration's table reads: empty answers, whatever is asked.
  const table = () => {
    const query: Record<string, unknown> = { then: (resolve: (v: object) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve) };
    for (const method of ["select", "eq", "in", "order", "not", "limit"]) query[method] = () => query;
    return query;
  };
  return {
    rpc: vi.fn((name: string) => name === "marketplace_page" ? awaited(fresh.page ?? MISSING)
      : name === "marketplace_count" ? awaited(fresh.count ?? MISSING)
      : name === "search_word_corrections" ? awaited(fresh.corrections ?? MISSING)
      : name === "listing_engagement_counts" ? awaited(fresh.engagement ?? { data: [], error: null })
      : name === "seller_review_summaries" ? awaited(fresh.reviews ?? { data: [], error: null })
      : name === "listing_watch_counts" || name === "seller_active_counts" ? awaited({ data: [], error: null }) : legacy),
    from: vi.fn(table),
  } as unknown as SupabaseClient<Database>;
}
/** The calls made to the original path's retrieval functions, in order. */
const legacyCalls = (supabase: SupabaseClient<Database>) =>
  vi.mocked(supabase.rpc).mock.calls.filter((call) => !NEW_FUNCTIONS.includes(call[0] as string));
beforeEach(() => vi.clearAllMocks());

it("reports retrieval failure with a reference and an unknown total, never as an empty search", async () => {
  const page = await fetchListings(client({ data: null, count: null, error: { code: "PGRST202", message: "Function unavailable" } }), { q: "coilovers" });
  expect(page.status).toBe("error");
  expect(page.total).toBeNull();
  expect(capture).not.toHaveBeenCalled();
  if (page.status !== "error") throw new Error("Expected a query failure");
  expect(page.errorReference).toMatch(/^[\da-f-]{36}$/);
  expect(reportError).toHaveBeenCalledWith("[marketplace] listing query failed", expect.objectContaining({ reference: page.errorReference, code: "PGRST202" }));
});

it("keeps a successful zero-match result distinct from failure", async () => {
  const page = await fetchListings(client({ data: [], count: 0, error: null }), { q: "unlisted item" });
  expect(page).toMatchObject({ status: "success", total: 0, results: [], hasMore: false });
  expect(capture).not.toHaveBeenCalled(); // Server renders and prefetches are not shopper events.
  expect(reportError).not.toHaveBeenCalled();
});

it("retains a known total on an empty later page so the UI can offer page one", async () => {
  const page = await fetchListings(client({ data: [], count: 12, error: null }), { page: "2" });
  expect(page).toMatchObject({ status: "success", total: 12, page: 2, results: [] });
});

it("starts retrieval before shared garage data finishes and does not fetch that context twice", async () => {
  const supabase = client({ data: [], count: 0, error: null });
  let release!: (value: []) => void;
  const garage = new Promise<[]>(resolve => { release = resolve; });
  const pending = fetchListings(supabase, { vehicle: "12" }, "viewer", { garage, selection: Promise.resolve(null) });
  expect(supabase.rpc).toHaveBeenCalledWith("marketplace_page", expect.objectContaining({ p_vehicle: "12" }));
  expect(resolveVehicleFilter).not.toHaveBeenCalled();
  release([]);
  expect(await pending).toMatchObject({ status: "success", total: 0 });
  expect(supabase.rpc).toHaveBeenCalledWith("marketplace_browse_rows", expect.objectContaining({ p_vehicle: "12" }), expect.anything());
});

it("starts social lookups while fitment is still loading", async () => {
  const started: string[] = [];
  let releaseFitment!: () => void;
  const fitment = new Promise<{ data: [] }>(resolve => { releaseFitment = () => resolve({ data: [] }); });
  const supabase = client({ data: [{ id: "listing", title: "Brakes", price_cents: 100, condition: "used", location: null }], count: 1, error: null });
  supabase.from = vi.fn((table: string) => {
    const query = {
      select: () => query, eq: () => query, in: () => query, order: () => query, limit: () => query,
      then: (resolve: (value: { data: [] }) => unknown) => {
        started.push(table);
        return (table === "listing_fitments" ? fitment : Promise.resolve({ data: [] as [] })).then(resolve);
      },
    };
    return query;
  }) as unknown as typeof supabase.from;
  const pending = fetchListings(supabase, {}, "viewer", { garage: Promise.resolve([]), selection: Promise.resolve({ makeId: 1, modelId: null, make: "BMW", model: null, label: "BMW" }) });
  // Allow the thenable queries to start without resolving the fitment request.
  await vi.waitFor(() => expect(started).toContain("listing_fitments"));
  expect(supabase.rpc).toHaveBeenCalledWith("listing_engagement_counts", { p_listings: ["listing"] });
  releaseFitment();
  expect(await pending).toMatchObject({ status: "success", total: 1 });
});

it("sends a text search to the search entry point, and to the browse function if that isn't deployed yet", async () => {
  const supabase = client({ data: [], count: 0, error: null });
  await fetchListings(supabase, { q: "coilovers" });
  expect(legacyCalls(supabase)).toHaveLength(1);
  expect(supabase.rpc).toHaveBeenCalledWith("marketplace_search_browse_rows", expect.objectContaining({ p_query: "coilovers" }), { count: "exact" });

  const older = client({ data: [], count: 0, error: null });
  const range = (older.rpc("marketplace_browse_rows") as unknown as { range: ReturnType<typeof vi.fn> }).range;
  range.mockResolvedValueOnce(MISSING);
  vi.mocked(older.rpc).mockClear();
  const page = await fetchListings(older, { q: "coilovers" });
  expect(legacyCalls(older).map((call) => call[0])).toEqual(["marketplace_search_browse_rows", "marketplace_browse_rows"]);
  expect(page).toMatchObject({ status: "success", total: 0 });
});

it("sends a saved-search worker's text search to the search entry point", () => {
  const supabase = client({ data: [], count: 0, error: null });
  listingRowsQuery(supabase, { q: "coilovers", category: "suspension" }, "owner");
  expect(supabase.rpc).toHaveBeenCalledWith("marketplace_search_browse_rows", expect.objectContaining({ p_query: "coilovers", p_viewer: "owner" }), { count: "exact" });
  listingRowsQuery(supabase, { q: "  ", category: "suspension" }, "owner");
  expect(supabase.rpc).toHaveBeenLastCalledWith("marketplace_browse_rows", expect.objectContaining({ p_viewer: "owner" }), { count: "exact" });
});

it("does not ask the database to count a view whose total the page already knows", async () => {
  const supabase = client({ data: [], count: null, error: null });
  const page = await fetchListings(supabase, { page: "2" }, undefined, { garage: Promise.resolve([]), selection: Promise.resolve(null), total: Promise.resolve(40) });
  expect(legacyCalls(supabase)).toHaveLength(1);
  expect(supabase.rpc).not.toHaveBeenCalledWith("marketplace_count", expect.anything());
  expect(supabase.rpc).toHaveBeenCalledWith("marketplace_browse_rows", expect.anything(), {});
  expect(page).toMatchObject({ status: "success", total: 40, page: 2 });
});

it("counts the view itself when the page's total turned out not to be known", async () => {
  const supabase = client({ data: [], count: 7, error: null });
  const page = await fetchListings(supabase, {}, undefined, { garage: Promise.resolve([]), selection: Promise.resolve(null), total: Promise.resolve(undefined) });
  // The total is known to be unknown before the page is asked for, so the
  // page and its count come back in one request.
  expect(legacyCalls(supabase).map((call) => call[2])).toEqual([{ count: "exact" }]);
  expect(page).toMatchObject({ status: "success", total: 7 });
});

// ── marketplace_page (migration 20261011110000) ────────────────────────────

const row = (n: number) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, title: `Part ${n}`, price_cents: 1000 + n, condition: "used", location: null,
  created_at: `2026-10-05T10:00:${String(59 - (n % 60)).padStart(2, "0")}.123456+00:00`,
  // Saved as a draft a month earlier than it went on sale: Newest is by the
  // publication time, never the row's creation (N73).
  published_at: `2026-11-05T10:00:${String(59 - (n % 60)).padStart(2, "0")}.654321+00:00`,
});

it("reads a page through marketplace_page, one part more than a page to know there is another", async () => {
  const supabase = client(MISSING, { page: { data: Array.from({ length: 25 }, (_, n) => row(n)), error: null }, count: { data: 40, error: null } });
  const page = await fetchListings(supabase, { condition: "used" });
  expect(supabase.rpc).toHaveBeenCalledWith("marketplace_page", expect.objectContaining({ p_condition: "used", p_limit: 25, p_offset: 0, p_sort: "newest" }));
  expect(legacyCalls(supabase)).toHaveLength(0);
  expect(page).toMatchObject({ status: "success", total: 40, hasMore: true, totalIsCapped: false });
  if (page.status !== "success") throw new Error("expected a page");
  expect(page.results).toHaveLength(24);
  // The next page starts after the 24th part shown, to the microsecond.
  expect(decodePosition(page.nextCursor ?? undefined, "newest")).toEqual({ created: row(23).published_at, id: row(23).id });
});

it("orders Newest and positions it by when a part was published, not when its row was made (N73)", async () => {
  const supabase = client(MISSING, { page: { data: Array.from({ length: 25 }, (_, n) => row(n)), error: null }, count: { data: 40, error: null } });
  const page = await fetchListings(supabase, {});
  const pageQuery = vi.mocked(supabase.rpc).mock.results.find((_, i) => vi.mocked(supabase.rpc).mock.calls[i][0] === "marketplace_page")!.value;
  expect(pageQuery.select).toHaveBeenCalledWith(expect.stringContaining("published_at"));
  expect(pageQuery.order).toHaveBeenCalledWith("published_at", { ascending: false });
  expect(pageQuery.order).not.toHaveBeenCalledWith("created_at", expect.anything());
  if (page.status !== "success") throw new Error("expected a page");
  const next = decodePosition(page.nextCursor ?? undefined, "newest");
  expect(next?.created).toBe(row(23).published_at);
  // The next page asks the database for parts published before that one.
  const following = client(MISSING, { page: { data: [row(24)], error: null }, count: { data: 40, error: null } });
  await fetchListings(following, { page: "2", after: page.nextCursor ?? undefined });
  expect(following.rpc).toHaveBeenCalledWith("marketplace_page", expect.objectContaining({ p_after_created: row(23).published_at, p_after_id: row(23).id }));
});

it("the offset fallback orders Newest by publication too", async () => {
  const supabase = client({ data: [], count: 0, error: null });
  await fetchListings(supabase, {});
  const legacy = vi.mocked(supabase.rpc).mock.results.find((_, i) => vi.mocked(supabase.rpc).mock.calls[i][0] === "marketplace_browse_rows")!.value;
  expect(legacy.order).toHaveBeenCalledWith("published_at", { ascending: false });
  expect(legacy.select).toHaveBeenCalledWith(expect.stringContaining("published_at"));
});

it("counts a filtered view only up to the cap, and says so", async () => {
  const supabase = client(MISSING, { page: { data: [row(1)], error: null }, count: { data: COUNT_CAP + 1, error: null } });
  const page = await fetchListings(supabase, { brand: "Brembo" });
  expect(supabase.rpc).toHaveBeenCalledWith("marketplace_count", expect.objectContaining({ p_brand: "Brembo", p_cap: COUNT_CAP + 1 }));
  expect(page).toMatchObject({ status: "success", total: COUNT_CAP, totalIsCapped: true });
});

it("a typed search answered by Postgres is capped at 1,000 matches", async () => {
  const supabase = client(MISSING, { page: { data: [row(1)], error: null }, count: { data: SEARCH_CAP + 1, error: null } });
  const page = await fetchListings(supabase, { q: "kit" });
  expect(page).toMatchObject({ status: "success", total: SEARCH_CAP, totalIsCapped: true, totalCap: SEARCH_CAP });
});

it("says which words Postgres' search also searched for a misspelt one", async () => {
  const corrections = [{ word: "brmbo", correction: "brembo" }];
  const supabase = client(MISSING, { page: { data: [row(1)], error: null }, count: { data: 1, error: null }, corrections: { data: corrections, error: null } });
  const page = await fetchListings(supabase, { q: "brmbo" });
  expect(supabase.rpc).toHaveBeenCalledWith("search_word_corrections", { p_query: "brmbo" });
  expect(page).toMatchObject({ status: "success", total: 1, corrections });
  // Without the word list (migration unapplied), the page says nothing.
  const older = await fetchListings(client(MISSING, { page: { data: [row(1)], error: null }, count: { data: 1, error: null } }), { q: "brmbo" });
  expect(older).not.toHaveProperty("corrections");
  // A browse without words doesn't ask.
  const browse = client(MISSING, { page: { data: [row(1)], error: null }, count: { data: 1, error: null } });
  await fetchListings(browse, {});
  expect(browse.rpc).not.toHaveBeenCalledWith("search_word_corrections", expect.anything());
});

it("reads the next page from a position, and the previous page back from one", async () => {
  const last = row(7);
  const after = encodePosition("price_asc", last);
  const supabase = client(MISSING, { page: { data: [row(8)], error: null }, count: { data: 30, error: null } });
  await fetchListings(supabase, { sort: "price_asc", page: "3", after });
  expect(supabase.rpc).toHaveBeenCalledWith("marketplace_page", expect.objectContaining({ p_after_id: last.id, p_after_price: last.price_cents, p_before: false }));
  expect(supabase.rpc).not.toHaveBeenCalledWith("marketplace_page", expect.objectContaining({ p_offset: expect.anything() }));

  // Reading back, the extra part is the first one, and there is always a next page.
  const back = client(MISSING, { page: { data: Array.from({ length: 25 }, (_, n) => row(n)), error: null }, count: { data: 90, error: null } });
  const page = await fetchListings(back, { page: "2", before: encodePosition("newest", row(30)) });
  expect(back.rpc).toHaveBeenCalledWith("marketplace_page", expect.objectContaining({ p_before: true, p_after_id: row(30).id }));
  if (page.status !== "success") throw new Error("expected a page");
  expect(page.results.map((r) => r.id)).toEqual(Array.from({ length: 24 }, (_, n) => row(n + 1).id));
  expect(page.hasMore).toBe(true);
});

it("ignores a position from another sort and reads the page by skipping", async () => {
  const supabase = client(MISSING, { page: { data: [], error: null }, count: { data: 0, error: null } });
  await fetchListings(supabase, { sort: "price_desc", page: "2", after: encodePosition("newest", row(1)) });
  expect(supabase.rpc).toHaveBeenCalledWith("marketplace_page", expect.objectContaining({ p_offset: 24 }));
  expect(decodePosition("bm90LWEtdG9rZW4", "newest")).toBeNull();
  expect(decodePosition(encodePosition("newest", row(1)).slice(0, -2) + "zz", "newest")).toBeNull();
});

it("N30: card likes and questions come counted from the database, past 1,000; nothing the card no longer shows is read (round 9, 34)", async () => {
  const listing = { id: "listing", title: "Brakes", price_cents: 100, condition: "used", location: null, seller_id: "seller" };
  const supabase = client({ data: [listing], count: 1, error: null }, {
    engagement: { data: [{ listing_id: "listing", likes: 1500, questions: 1203 }], error: null },
    reviews: { data: [{ seller_id: "seller", review_count: 1042, rating_avg: 4.6666 }], error: null },
  });
  const tables: string[] = [];
  const from = supabase.from;
  supabase.from = vi.fn((table: string) => {
    tables.push(table);
    if (table === "profiles") {
      const query: Record<string, unknown> = { then: (resolve: (v: object) => unknown) => Promise.resolve({ data: [{ id: "seller", display_name: "Sam", username: "sam", avatar_url: null }], error: null }).then(resolve) };
      for (const method of ["select", "eq", "in", "order", "not", "limit"]) query[method] = () => query;
      return query;
    }
    return (from as unknown as (t: string) => unknown)(table);
  }) as unknown as typeof supabase.from;
  const page = await fetchListings(supabase, {});
  if (page.status !== "success") throw new Error("expected a page");
  expect(page.results[0]).toMatchObject({ like_count: 1500, question_count: 1203 });
  expect(page.results[0].seller).toEqual({ name: "Sam", username: "sam", avatar_url: null });
  // M-14 took seller ratings, seller part counts and watchers off the card:
  // they are not read for it.
  const asked = vi.mocked(supabase.rpc).mock.calls.map((call) => call[0]);
  expect(asked).not.toContain("seller_review_summaries");
  expect(asked).not.toContain("seller_active_counts");
  expect(asked).not.toContain("listing_watch_counts");
  expect(page.results[0]).not.toHaveProperty("watch_count");
  // Nothing fetched row by row to be counted here.
  expect(tables).not.toContain("likes");
  expect(tables).not.toContain("listing_questions");
  expect(tables).not.toContain("reviews");
});

it("reads one cover photo a listing, and the rest only for a listing whose first photo is gone", async () => {
  // Every read of listing_images, as the filters it was built with.
  const reads: [string, ...unknown[]][][] = [];
  const supabase = {
    from: vi.fn((table: string) => {
      const filters: [string, ...unknown[]][] = [];
      if (table === "listing_images") reads.push(filters);
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "order", "limit"]) {
        query[method] = (...args: unknown[]) => {
          filters.push([method, ...args]);
          return query;
        };
      }
      query.then = (resolve: (value: { data: unknown[] }) => unknown) => {
        if (table !== "listing_images") return resolve({ data: [] });
        // The first read is the covers: "a" has one at position 0, "b" has none there.
        if (reads.indexOf(filters) === 0) return resolve({ data: [{ listing_id: "a", url: "https://x.test/a0.webp", position: 0 }] });
        return resolve({ data: [{ listing_id: "b", url: "https://x.test/b1.webp", position: 1 }, { listing_id: "b", url: "https://x.test/b2.webp", position: 2 }] });
      };
      return query;
    }),
    rpc: vi.fn(async () => ({ data: [] })),
  };
  const cards = await hydrateListingCards(supabase as never, [
    { id: "a", title: "A", price_cents: 100, condition: "used", location: null },
    { id: "b", title: "B", price_cents: 200, condition: "used", location: null },
  ] as never);
  expect(cards.map((card) => card.cover_url)).toEqual(["https://x.test/a0.webp", "https://x.test/b1.webp"]);
  // The page's listings, covers only, one row each at most.
  expect(reads[0]).toEqual(expect.arrayContaining([["in", "listing_id", ["a", "b"]], ["eq", "position", 0], ["limit", 2]]));
  // Only the listing that had no cover is read again.
  expect(reads).toHaveLength(2);
  expect(reads[1]).toEqual(expect.arrayContaining([["in", "listing_id", ["b"]], ["order", "position"]]));
});

it("gives each card its cover's shape from the same read: 4:3 when wide, square when square or upright (Tuner 5.1)", async () => {
  const reads: [string, ...unknown[]][][] = [];
  const supabase = {
    from: vi.fn((table: string) => {
      const filters: [string, ...unknown[]][] = [];
      if (table === "listing_images") reads.push(filters);
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "order", "limit"]) {
        query[method] = (...args: unknown[]) => {
          filters.push([method, ...args]);
          return query;
        };
      }
      query.then = (resolve: (value: { data: unknown[] }) => unknown) => {
        if (table !== "listing_images") return resolve({ data: [] });
        return resolve({
          data: [
            { listing_id: "sq", url: "https://x.test/sq.webp", position: 0, width: 1080, height: 1080 },
            { listing_id: "up", url: "https://x.test/up.webp", position: 0, width: 1080, height: 1350 },
            { listing_id: "wide", url: "https://x.test/wide.webp", position: 0, width: 1600, height: 1200 },
            // Saved before sizes were kept, or a database without the columns.
            { listing_id: "old", url: "https://x.test/old.webp", position: 0, width: null, height: null },
            { listing_id: "bare", url: "https://x.test/bare.webp", position: 0 },
          ],
        });
      };
      return query;
    }),
    rpc: vi.fn(async () => ({ data: [] })),
  };
  const ids = ["sq", "up", "wide", "old", "bare"];
  const cards = await hydrateListingCards(
    supabase as never,
    ids.map((id) => ({ id, title: id, price_cents: 100, condition: "used", location: null })) as never,
  );
  expect(cards.map((card) => [card.id, card.cover_shape])).toEqual([
    ["sq", "square"],
    ["up", "square"],
    ["wide", "wide"],
    ["old", "wide"],
    ["bare", "wide"],
  ]);
  // One read of the covers, the one the cards already made, and the whole
  // row, so it works on a database with or without the size columns.
  expect(reads).toHaveLength(1);
  expect(reads[0]).toEqual(expect.arrayContaining([["select", "*"]]));
});

it("never names a private car a part came off, even to a client that can read every car", async () => {
  const carReads: [string, ...unknown[]][][] = [];
  const supabase = {
    from: vi.fn((table: string) => {
      const filters: [string, ...unknown[]][] = [];
      if (table === "cars") carReads.push(filters);
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "order", "limit"]) {
        query[method] = (...args: unknown[]) => {
          filters.push([method, ...args]);
          return query;
        };
      }
      // An admin client: every car comes back, whatever the filters ask.
      query.then = (resolve: (value: { data: unknown[] }) => unknown) =>
        resolve({
          data:
            table === "cars"
              ? [
                  { id: "private", year: 1999, make: "Nissan", model: "Skyline GT-R", slug: "hidden", is_public: false },
                  { id: "public", year: 2003, make: "BMW", model: "M3", slug: "e46", is_public: true },
                ]
              : [],
        });
      return query;
    }),
    rpc: vi.fn(async () => ({ data: [] })),
  };
  const cards = await hydrateListingCards(supabase as never, [
    { id: "a", title: "A", price_cents: 100, condition: "used", location: null, source_car_id: "private" },
    { id: "b", title: "B", price_cents: 200, condition: "used", location: null, source_car_id: "public" },
  ] as never);
  expect(cards[0]).toMatchObject({ source_car_name: null, source_car_slug: null });
  expect(cards[1]).toMatchObject({ source_car_name: "2003 BMW M3", source_car_slug: "e46" });
  // And it asks only for public cars.
  expect(carReads[0]).toEqual(expect.arrayContaining([["eq", "is_public", true]]));
});


it("hands a caller the public cars the parts came off, as read for the cards, so Home never reads them again (round 9, 34)", async () => {
  const carsAsked: unknown[][] = [];
  const supabase = {
    from: vi.fn((table: string) => {
      const filters: unknown[] = [];
      if (table === "cars") carsAsked.push(filters);
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "order", "limit"]) {
        query[method] = (...args: unknown[]) => {
          filters.push([method, ...args]);
          return query;
        };
      }
      query.then = (resolve: (value: { data: unknown[] }) => unknown) =>
        resolve({ data: table === "cars" ? [{ id: "donor", year: 2003, make: "BMW", model: "M3", slug: "m3", is_public: true }] : [] });
      return query;
    }),
    rpc: vi.fn(async () => ({ data: [] })),
  };
  const read = new Map<string, { make: string | null; model: string | null }>();
  await hydrateListingCards(supabase as never, [{ id: "a", title: "A", price_cents: 100, condition: "used", location: null, source_car_id: "donor" }] as never, read);
  expect(carsAsked).toHaveLength(1);
  expect(carsAsked[0]).toContainEqual(["eq", "is_public", true]);
  expect([...read]).toEqual([["donor", { make: "BMW", model: "M3" }]]);
});

/** A theme's reads: `matches` parts for sale, handed over as PostgREST does
 *  (a range, or ids up to a limit). */
function themeClient(matches: number, failing: { count?: boolean } = {}) {
  const asked: string[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  const supabase = client({ data: [], error: null });
  const other = supabase.rpc;
  supabase.rpc = vi.fn((name: string, ...rest: unknown[]) => {
    if (name !== "marketplace_browse_rows") return (other as unknown as (...args: unknown[]) => unknown)(name, ...rest);
    const query: Record<string, unknown> = {};
    for (const step of ["select", "or", "eq", "order"]) query[step] = () => query;
    const ids = (from: number, to: number) => Array.from({ length: Math.max(0, Math.min(to, matches) - from) }, (_, i) => ({ id: `p${from + i}`, title: "Boost gauge", price_cents: 100, condition: null, location: null }));
    query.range = (from: number, to: number) => { asked.push("page"); return Promise.resolve({ data: ids(from, to + 1), error: null }); };
    query.limit = (most: number) => { asked.push("count"); return held.then(() => (failing.count ? { data: null, error: { code: "57014", message: "timeout" } } : { data: ids(0, most), error: null })); };
    return query;
  }) as unknown as typeof supabase.rpc;
  return { supabase, asked, release };
}
const themed = async (matches: number, page: number, failing?: { count?: boolean }) => {
  const { supabase, release } = themeClient(matches, failing);
  release();
  const read = await fetchListings(supabase, { way: "boost", page: String(page) });
  if (read.status !== "success") throw new Error("the theme failed");
  return [read.results.length, read.hasMore, read.total, read.totalIsCapped ?? false];
};

it("asks for a theme's page without waiting for its count (M-1)", async () => {
  const { supabase, asked, release } = themeClient(30);
  const pending = fetchListings(supabase, { way: "boost" });
  expect(asked.sort()).toEqual(["count", "page"]);
  release();
  expect(await pending).toMatchObject({ status: "success", total: 30, hasMore: true });
});

it("pages a theme to its last part, past where its count stops (M-1)", async () => {
  // Parts drawn, whether there is a next page, the count, and whether that is a floor.
  expect(await themed(1000, 41)).toEqual([24, true, 1000, true]);
  expect(await themed(1000, 42)).toEqual([16, false, 1000, false]);
  expect(await themed(1008, 42)).toEqual([24, false, 1008, false]);
  expect(await themed(1009, 42)).toEqual([24, true, 1008, true]);
  expect(await themed(1009, 43)).toEqual([1, false, 1009, false]);
  expect(await themed(0, 1)).toEqual([0, false, 0, false]);
});

it("invents no total on a theme's page past its end (M-1)", async () => {
  expect(await themed(12, 3)).toEqual([0, false, 12, false]);
  // Past where the count stops, it is still a floor.
  expect(await themed(1009, 60)).toEqual([0, false, 1000, true]);
});

it("says a theme's count that failed is at least the parts seen, and reports it", async () => {
  expect(await themed(60, 1, { count: true })).toEqual([24, true, 24, true]);
  expect(reportError).toHaveBeenCalledWith("[marketplace] theme count failed", expect.objectContaining({ code: "57014" }));
  expect(await themed(20, 1, { count: true })).toEqual([20, false, 20, false]);
  expect(await themed(0, 1, { count: true })).toEqual([0, false, 0, false]);
});
