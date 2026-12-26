import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * N72 — a refused create-listing must not trap the seller: the database's
 * bounds are checked before anything is claimed, a refusal after the claim
 * gives the claim back, and the seller's next, changed request (the
 * suggested "save as draft") goes through on the same form. The database's
 * own refusals (20261107210000) come back in the seller's words.
 */

const SELLER = "00000000-0000-4000-8000-000000000001";
const REQUEST = "11111111-1111-4111-8111-111111111111";
const LISTING = "22222222-2222-4222-8222-222222222222";
const CREATED = "2026-12-27T10:00:00.000001+00:00";
const EDITED_SINCE = "2026-12-27T10:05:00.000001+00:00";

const state = vi.hoisted(() => ({
  calls: [] as { name: string; args: Record<string, unknown> }[],
  canPublish: true,
  saveError: null as { code: string; message: string } | null,
  saved: {} as Record<string, unknown>,
  agent: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error(`redirect ${to}`), { digest: `NEXT_REDIRECT;${to}` });
  },
}));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ capture: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/payments/connect", () => ({ sellerCanPublish: async () => state.canPublish }));
vi.mock("@/lib/rate-limit", () => ({ RATE_LIMITS: { createListing: {} }, allowAction: async () => true, rateLimitMessage: () => "slow down" }));
vi.mock("@/lib/media-lifecycle", () => ({
  deleteMediaIfUnreferenced: vi.fn(),
  finalizeMediaUrls: vi.fn(),
  scheduleMediaCleanup: vi.fn(),
}));
vi.mock("@/lib/media-url", () => ({
  keepValidGalleryImages: (values: unknown) => (Array.isArray(values) ? values : []),
}));
vi.mock("@/lib/listing-import/consume", () => ({ consumeListingImport: vi.fn() }));
vi.mock("@/features/agent/actions", () => ({ saveListingAgentForRequest: state.agent }));
vi.mock("@/features/commerce/fulfillment", () => ({ fulfillmentProfileReady: () => true, loadFulfillmentProfile: vi.fn() }));
vi.mock("@/lib/shipping/provider", () => ({ integratedShippingEnabled: () => false }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: SELLER } } }) },
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.calls.push({ name, args });
      if (name === "claim_listing_creation") return { data: { listing_id: LISTING, completed: false, fresh: true }, error: null };
      if (name === "discard_listing_creation") return { data: true, error: null };
      if (name === "save_listing_creation") {
        return state.saveError
          ? { data: null, error: state.saveError }
          : { data: { listing_id: LISTING, completed: true, replayed: false, ...state.saved }, error: null };
      }
      return { data: null, error: null };
    },
    // The listing as it stands now: edited since the request created it.
    from: () => {
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq"]) query[method] = () => query;
      query.maybeSingle = async () => ({ data: { updated_at: EDITED_SINCE }, error: null });
      return query;
    },
  }),
}));

const { createListing } = await import("./actions");
const { PAYOUTS_REQUIRED, PHOTO_REQUIRED } = await import("./listing-refusal");

function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  const fields: Record<string, string> = {
    title: "Garrett G25-660",
    category: "performance",
    price: "900",
    shipping: "25",
    condition: "new",
    request_id: REQUEST,
    image_urls: JSON.stringify([{ url: `https://proj.supabase.co/storage/v1/object/public/listing-images/${SELLER}/a.webp`, alt: null }]),
    ...overrides,
  };
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const names = () => state.calls.map((call) => call.name);

beforeEach(() => {
  state.calls = [];
  state.canPublish = true;
  state.saveError = null;
  state.saved = {};
  state.agent.mockReset();
  state.agent.mockResolvedValue({});
});

describe("createListing refusals (N72)", () => {
  it("refuses a location or shipping the database would refuse, before claiming anything", async () => {
    expect(await createListing({}, form({ location: "x".repeat(121) }))).toEqual({
      error: "Keep the location under 120 characters.",
    });
    expect(await createListing({}, form({ shipping: "100000.01" }))).toEqual({
      error: "Shipping can't be more than $100,000.",
    });
    expect(names()).toEqual([]);
  });

  it("gives the claim back when payouts refuse the publish, and lets the same form save a draft", async () => {
    state.canPublish = false;
    expect(await createListing({}, form())).toEqual({ error: PAYOUTS_REQUIRED });
    expect(names()).toEqual(["claim_listing_creation", "discard_listing_creation"]);
    const [claim, discard] = state.calls;
    expect(discard.args).toEqual({ p_request: REQUEST, p_payload_hash: claim.args.p_payload_hash });

    // The suggested next step, on the same request id: a changed payload.
    state.calls = [];
    await expect(createListing({}, form({ save_draft: "1" }))).rejects.toThrow(`redirect /listings/${LISTING}/edit?saved=draft`);
    expect(names()).toEqual(["claim_listing_creation", "save_listing_creation"]);
    expect(state.calls[0].args.p_request).toBe(REQUEST);
    expect(state.calls[0].args.p_payload_hash).not.toBe(claim.args.p_payload_hash);
    expect((state.calls[1].args.p_listing as { status: string }).status).toBe("draft");
  });

  it("says what the database refused, in the seller's words", async () => {
    state.saveError = { code: "LS001", message: "Publishing needs payouts set up first" };
    expect(await createListing({}, form())).toEqual({ error: PAYOUTS_REQUIRED });
    state.saveError = { code: "23514", message: "A live listing needs at least one photo" };
    expect(await createListing({}, form())).toEqual({ error: PHOTO_REQUIRED });
    state.saveError = { code: "XX000", message: "boom" };
    expect((await createListing({}, form())).error).toMatch(/Your form is still here/);
  });
});

describe("a listing's amounts are read the way they are written", () => {
  const saved = () => state.calls.find((call) => call.name === "save_listing_creation")?.args.p_listing as Record<string, unknown>;

  it("reads a dollar sign, a comma and cents in the price, shipping and lowest offer", async () => {
    await expect(createListing({}, form({ price: "$1,250.50", shipping: "1,000", offer_floor: "$1,100" }))).rejects.toThrow(`redirect /listings/${LISTING}`);
    expect(saved()).toMatchObject({ price_cents: 125050, shipping_cents: 100000, offer_floor_cents: 110000 });
  });

  it("refuses text that isn't an amount, saying which field and why, before claiming anything", async () => {
    const comma = "A comma only marks thousands, as in 1,250. For cents, use a point, as in 12.50.";
    expect(await createListing({}, form({ price: "12,50" }))).toEqual({ error: `Enter a valid price. ${comma}` });
    expect(await createListing({}, form({ price: "" }))).toEqual({ error: "Enter a valid price." });
    expect(await createListing({}, form({ price: "-5" }))).toEqual({ error: "Enter a valid price. An amount can't be less than zero." });
    expect(await createListing({}, form({ shipping: "1,2,3" }))).toEqual({ error: `Enter a valid shipping cost. ${comma}` });
    expect(await createListing({}, form({ offer_floor: "9.999" }))).toEqual({ error: "Enter a valid lowest offer. Cents are two figures, as in 12.50." });
    expect(names()).toEqual([]);
  });

  it("reads an agent's target the same way, and refuses one that isn't an amount", async () => {
    const agent = { offer_floor: "600", agent_present: "1", agent_stamp: "none", agent_on: "on", agent_style: "balanced", agent_ack: "on" };
    expect(await createListing({}, form({ ...agent, agent_target: "8,50" }))).toEqual({
      error: "Enter a valid target. A comma only marks thousands, as in 1,250. For cents, use a point, as in 12.50.",
    });
    state.saved = { listing_version: CREATED };
    await expect(createListing({}, form({ ...agent, price: "1,900", agent_target: "$1,850" }))).rejects.toThrow(`redirect /listings/${LISTING}`);
    expect(state.agent.mock.calls[0][0]).toMatchObject({ targetCents: 185000 });
  });
});

describe("a new listing's agent step (second review, findings 2 and 4)", () => {
  const withAgent = () => form({
    offer_floor: "600", agent_present: "1", agent_stamp: "none", agent_on: "on", agent_target: "850", agent_style: "balanced", agent_ack: "on",
  });

  it("is bound to the version the request created, not to a later edit's", async () => {
    // The first answer was lost; the seller edited the listing, then resent.
    state.saved = { replayed: true, listing_version: CREATED };
    await expect(createListing({}, withAgent())).rejects.toThrow(`redirect /listings/${LISTING}`);
    expect(state.agent).toHaveBeenCalledOnce();
    expect(state.agent.mock.calls[0][0]).toMatchObject({ creation: true, requestId: REQUEST, listingId: LISTING, listingVersion: CREATED });
  });

  it("asks the seller to check when the version was never recorded, and applies nothing", async () => {
    state.saved = { replayed: true, listing_version: null };
    await expect(createListing({}, withAgent())).rejects.toThrow(`redirect /listings/${LISTING}/edit?agent=check`);
    expect(state.agent).not.toHaveBeenCalled();
  });

  it.each([
    [{ error: "x", stale: true }, "check"],
    [{ error: "x", unknown: true }, "check"],
    [{ error: "x", refused: "mode" }, "mode"],
    [{ error: "x", refused: "closed" }, "closed"],
    [{ error: "x" }, "failed"],
  ])("sends %o to the edit page's own words", async (outcome, said) => {
    state.saved = { listing_version: CREATED };
    state.agent.mockResolvedValue(outcome);
    await expect(createListing({}, withAgent())).rejects.toThrow(`redirect /listings/${LISTING}/edit?agent=${said}`);
  });
});
