import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A brand is saved in the spelling DRVN already has (Neil's rulings of
 * 26 December 2026): "ohlins", "ÖHLINS" and " Öhlins " all save as
 * "Öhlins" when that is what is listed. A brand nobody has listed is saved
 * as typed.
 */

const SELLER = "00000000-0000-4000-8000-000000000001";
const REQUEST = "11111111-1111-4111-8111-111111111111";
const LISTING = "22222222-2222-4222-8222-222222222222";

const state = vi.hoisted(() => ({
  calls: [] as { name: string; args: Record<string, unknown> }[],
  brands: [] as { brand: string; total: number }[],
  brandReads: 0,
  listing: { status: "active", brand: null as string | null, reserved_until: null },
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error(`redirect ${to}`), { digest: `NEXT_REDIRECT;${to}` });
  },
}));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ capture: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/payments/connect", () => ({ sellerCanPublish: async () => true }));
vi.mock("@/lib/rate-limit", () => ({ RATE_LIMITS: { createListing: {} }, allowAction: async () => true, rateLimitMessage: () => "slow down" }));
vi.mock("@/lib/media-lifecycle", () => ({ deleteMediaIfUnreferenced: vi.fn(), finalizeMediaUrls: vi.fn(), scheduleMediaCleanup: vi.fn() }));
vi.mock("@/lib/media-url", () => ({ keepValidGalleryImages: (values: unknown) => (Array.isArray(values) ? values : []) }));
vi.mock("@/lib/listing-import/consume", () => ({ consumeListingImport: vi.fn() }));
vi.mock("@/features/agent/actions", () => ({ saveListingAgentForRequest: async () => ({}) }));
vi.mock("@/features/commerce/fulfillment", () => ({ fulfillmentProfileReady: () => true, loadFulfillmentProfile: vi.fn() }));
vi.mock("@/lib/shipping/provider", () => ({ integratedShippingEnabled: () => false }));
// The brands with parts for sale, most parts first, as the Marketplace reads them.
vi.mock("@/lib/marketplace/live-brands", () => ({
  liveBrands: async () => {
    state.brandReads += 1;
    return state.brands;
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: SELLER } } }) },
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.calls.push({ name, args });
      if (name === "claim_listing_creation") return { data: { listing_id: LISTING, completed: false, fresh: true }, error: null };
      if (name === "save_listing_creation") return { data: { listing_id: LISTING, completed: true, replayed: false }, error: null };
      if (name === "save_listing_edit") return { data: { updated_at: "2026-12-26T10:00:30.000001+00:00", removed_image_urls: [] }, error: null };
      return { data: null, error: null };
    },
    from: () => {
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "limit"]) query[method] = () => query;
      query.maybeSingle = async () => ({ data: state.listing, error: null });
      return query;
    },
  }),
}));

const { createListing, updateListing } = await import("./actions");

function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  const fields: Record<string, string> = {
    title: "Garrett G25-660",
    category: "performance",
    price: "900",
    shipping: "25",
    condition: "used",
    request_id: REQUEST,
    image_urls: JSON.stringify([{ url: `https://proj.supabase.co/storage/v1/object/public/listing-images/${SELLER}/a.webp`, alt: null }]),
    ...overrides,
  };
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}
const args = (name: string) => state.calls.find((call) => call.name === name)!.args;

async function created(brand: string) {
  state.calls = [];
  await expect(createListing({}, form({ brand }))).rejects.toThrow(/^redirect /);
  return (args("save_listing_creation").p_listing as { brand: string | null }).brand;
}
async function edited(brand: string) {
  state.calls = [];
  const result = await updateListing({}, form({ id: LISTING, expected_updated_at: "2026-12-26T10:00:00+00:00", brand }));
  expect(result.ok).toBe("Listing updated.");
  return (args("save_listing_edit").p_fields as { brand: string | null }).brand;
}

beforeEach(() => {
  state.calls = [];
  state.brandReads = 0;
  state.brands = [
    { brand: "Öhlins", total: 14 },
    { brand: "KW", total: 9 },
  ];
  state.listing = { status: "active", brand: null, reserved_until: null };
});

describe("the brand a new listing is saved with", () => {
  it("is the existing spelling, however it was typed", async () => {
    expect(await created("ohlins")).toBe("Öhlins");
    expect(await created("ÖHLINS")).toBe("Öhlins");
    expect(await created(" Öhlins ")).toBe("Öhlins");
    expect(await created("kw")).toBe("KW");
  });

  it("is what was typed, trimmed, when nobody has listed that brand", async () => {
    expect(await created("Ohlins Racing")).toBe("Ohlins Racing");
    expect(await created("  Fortune Auto ")).toBe("Fortune Auto");
  });

  it("no brand typed: none saved, and the brands are not read", async () => {
    expect(await created("")).toBeNull();
    expect(state.brandReads).toBe(0);
  });

  it("the same form sent again is the same request, whatever the brands are by then", async () => {
    await created("ohlins");
    const first = args("claim_listing_creation").p_payload_hash;
    state.brands = [];
    expect(await created("ohlins")).toBe("ohlins");
    expect(args("claim_listing_creation").p_payload_hash).toBe(first);
  });
});

describe("the brand an edited listing is saved with", () => {
  it("is the existing spelling, however it was typed", async () => {
    state.listing.brand = "KW";
    expect(await edited("ohlins")).toBe("Öhlins");
    expect(await edited(" ÖHLINS ")).toBe("Öhlins");
    expect(await edited("Ohlins Racing")).toBe("Ohlins Racing");
  });

  it("lets a seller correct the spelling only their own live listing carries", async () => {
    state.brands = [
      { brand: "Öhlins", total: 14 },
      { brand: "bbs", total: 1 },
    ];
    state.listing.brand = "bbs";
    expect(await edited("BBS")).toBe("BBS");
    // A draft is not among the parts for sale: the one "bbs" is somebody else's.
    state.listing = { status: "draft", brand: "bbs", reserved_until: null };
    expect(await edited("BBS")).toBe("bbs");
  });
});
