import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Round 9, finding 10: a listing goes live only as a write that matched it.
 * Bound to a version, it makes live exactly that version or nothing; a
 * change that matched no row is never reported as done.
 */
const state = vi.hoisted(() => ({
  listing: { id: "listing-1", status: "draft", price_cents: 50000 } as Record<string, unknown> | null,
  written: { updated_at: "2026-12-17T10:01:00.000001+00:00" } as Record<string, unknown> | null,
  updates: [] as { value: unknown; filters: unknown[][] }[],
  order: [] as string[],
  agent: vi.fn(),
  replayed: false,
  mandate: null as Record<string, unknown> | null,
}));

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ capture: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/payments/connect", () => ({ sellerCanPublish: async () => true }));
vi.mock("@/lib/media-lifecycle", () => ({ deleteMediaIfUnreferenced: vi.fn(), finalizeMediaUrls: vi.fn(), scheduleMediaCleanup: vi.fn() }));
vi.mock("@/lib/listing-import/consume", () => ({ consumeListingImport: vi.fn() }));
vi.mock("@/features/agent/actions", () => ({
  saveListingAgentForRequest: async (input: unknown) => {
    state.order.push("agent");
    return state.agent(input);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "seller" } } }) },
    rpc: async (name: string) => {
      state.order.push(name);
      const edit = { updated_at: "2026-12-17T10:00:30.000001+00:00", removed_image_urls: [], replayed: state.replayed };
      if (name === "listing_edit_status") return { data: { committed: true, result: edit }, error: null };
      return { data: edit, error: null };
    },
    from: (table: string) => {
      const filters: unknown[][] = [];
      let update: unknown = null;
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "limit"]) {
        query[method] = (...args: unknown[]) => {
          filters.push([method, ...args]);
          return query;
        };
      }
      query.update = (value: unknown) => {
        update = value;
        return query;
      };
      query.maybeSingle = async () => {
        if (update) {
          state.order.push("live");
          state.updates.push({ value: update, filters });
          return { data: state.written, error: null };
        }
        return { data: table === "listings" ? state.listing : table === "agent_mandates" ? state.mandate : null, error: null };
      };
      query.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ count: 1, error: null }).then(resolve);
      return query;
    },
  }),
}));

import { checkListingEdit, setListingStatus, updateListing } from "./actions";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  state.listing = { id: "listing-1", status: "draft", price_cents: 50000 };
  state.written = { updated_at: "2026-12-17T10:01:00.000001+00:00" };
  state.updates.length = 0;
  state.order.length = 0;
  state.agent.mockReset();
  state.agent.mockResolvedValue({});
  state.replayed = false;
  state.mandate = null;
});

describe("going live (round 9, finding 10)", () => {
  it("makes live only the version it was given, from the status it read", async () => {
    const result = await setListingStatus(null, form({ id: "listing-1", status: "active", expected_updated_at: "2026-12-17T10:00:00+00:00" }));
    expect(result?.ok).toBe("Live — it's on the market.");
    expect(state.updates[0].value).toEqual({ status: "active" });
    expect(state.updates[0].filters).toContainEqual(["eq", "updated_at", "2026-12-17T10:00:00+00:00"]);
    expect(state.updates[0].filters).toContainEqual(["eq", "status", "draft"]);
  });

  it("says a change that matched nothing, never that it went live", async () => {
    state.written = null;
    const result = await setListingStatus(null, form({ id: "listing-1", status: "active", expected_updated_at: "2026-12-17T10:00:00+00:00" }));
    expect(result?.ok).toBeUndefined();
    expect(result?.error).toBe("It changed since this was saved — reload to see the latest, then try again.");
  });

  it("makes nothing live without the version the seller was looking at (round 9)", async () => {
    const plain = await setListingStatus(null, form({ id: "listing-1", status: "active" }));
    expect(plain?.error).toBe("This list is out of date. Reload it, then try again.");
    expect(state.updates).toEqual([]);
  });

  it("a retry of a change that already landed is done, and writes nothing, so no new version replaces the one shown (round 9)", async () => {
    state.listing = { id: "listing-1", status: "paused", price_cents: 50000 };
    const paused = await setListingStatus(null, form({ id: "listing-1", status: "paused" }));
    expect(paused?.ok).toBe("Paused and hidden from the market.");
    state.listing = { id: "listing-1", status: "active", price_cents: 50000 };
    const live = await setListingStatus(null, form({ id: "listing-1", status: "active", expected_updated_at: "2026-12-17T10:00:00+00:00" }));
    expect(live?.ok).toBe("Live — it's on the market.");
    expect(state.updates).toEqual([]);
  });

  it("pauses without one", async () => {
    state.listing = { id: "listing-1", status: "active", price_cents: 50000 };
    const paused = await setListingStatus(null, form({ id: "listing-1", status: "paused" }));
    expect(paused?.ok).toBe("Paused and hidden from the market.");
    expect(state.updates[0].filters.some((filter) => filter[0] === "eq" && filter[1] === "updated_at")).toBe(false);
  });
});

describe("Publish on a draft (round 9, findings 10 and 15)", () => {
  const publish = () =>
    form({
      id: "listing-1",
      expected_updated_at: "2026-12-17T10:00:00+00:00",
      request_id: "6f1d1a52-5a3b-4c1e-9d2f-0a1b2c3d4e5f",
      title: "Garrett GT2871R turbo",
      category: "performance",
      price: "500",
      offer_floor: "400",
      condition: "used",
      publish: "1",
      agent_present: "1",
      agent_on: "on",
      agent_ack: "on",
      agent_stamp: "none",
    });

  it("makes live the version its own save wrote, then sets the agent's limits, bound to this save's request and the live version", async () => {
    const result = await updateListing({}, publish());
    expect(state.order).toEqual(["save_listing_edit", "live", "agent"]);
    expect(state.agent).toHaveBeenCalledWith(expect.objectContaining({
      requestId: "6f1d1a52-5a3b-4c1e-9d2f-0a1b2c3d4e5f",
      creation: false,
      listingVersion: "2026-12-17T10:01:00.000001+00:00",
      expectedStamp: "none",
      on: true,
      minimumCents: 40000,
    }));
    expect(state.agent.mock.calls[0][0].payloadHash).toMatch(/^[0-9a-f]{64}$/);
    expect(state.updates[0].filters).toContainEqual(["eq", "updated_at", "2026-12-17T10:00:30.000001+00:00"]);
    expect(result).toMatchObject({ ok: "Published. It's on the market now.", outcome: "saved", version: "2026-12-17T10:01:00.000001+00:00" });
  });

  it("says when the agent's limits weren't set, rather than hiding it under Published", async () => {
    state.agent.mockResolvedValue({ error: "Your agent is off for now." });
    const result = await updateListing({}, publish());
    expect(result.ok).toBe("Published. It's on the market now, but your agent's limits weren't set: Your agent is off for now.");
  });

  it("publishes nothing, and sets no agent, when the listing moved on after the save", async () => {
    state.written = null;
    const result = await updateListing({}, publish());
    expect(state.order).toEqual(["save_listing_edit", "live"]);
    expect(result).toMatchObject({ outcome: "saved", version: "2026-12-17T10:00:30.000001+00:00" });
    expect(result.error).toBe("Saved as a draft, but not published: It changed since this was saved — reload to see the latest, then try again.");
  });

  it("a replay of a published draft never sets the agent from the old form (review finding 5)", async () => {
    state.replayed = true;
    state.listing = { id: "listing-1", status: "active", price_cents: 50000 };
    // The first attempt recorded its agent step: the replay is answered from it.
    const result = await updateListing({}, publish());
    expect(state.updates).toEqual([]);
    expect(result.error).toBeUndefined();
    expect(result.ok).toBe("Published. It's on the market now.");
    expect(state.order).toEqual(["save_listing_edit", "agent"]);
    // Bound to the draft version this save wrote, which publishing replaced:
    // with no record, the database refuses it as stale instead of applying it.
    expect(state.agent).toHaveBeenCalledWith(expect.objectContaining({ listingVersion: "2026-12-17T10:00:30.000001+00:00" }));
  });

  it("says to check the agent when a replay's agent step had nothing recorded (review finding 5)", async () => {
    state.replayed = true;
    state.listing = { id: "listing-1", status: "active", price_cents: 50000 };
    state.agent.mockResolvedValue({ error: "Your agent settings changed. Open the listing to check them.", stale: true });
    const result = await updateListing({}, publish());
    expect(result.ok).toBe("Published. It's on the market now. Open the listing to check your agent's settings.");
  });

  it("says a refused agent step in its own words, published or only saved (second review, finding 4)", async () => {
    const said = "Your agent didn't change, because it wasn't available. Save again later to set it.";
    state.agent.mockResolvedValue({ error: said, refused: "closed" });
    expect((await updateListing({}, publish())).ok).toBe(`Published. It's on the market now. ${said}`);
    const saveOnly = publish();
    saveOnly.delete("publish");
    expect((await updateListing({}, saveOnly)).ok).toBe(`Listing updated. ${said}`);
  });

  it("hands back the agent's stamp as the save left it, beside the version (second review, finding 3)", async () => {
    state.agent.mockResolvedValue({ ok: "Your agent is handling offers on this listing.", stamp: "b".repeat(32) });
    expect(await updateListing({}, publish())).toMatchObject({ version: "2026-12-17T10:01:00.000001+00:00", agentStamp: "b".repeat(32) });
    const saveOnly = publish();
    saveOnly.delete("publish");
    expect(await updateListing({}, saveOnly)).toMatchObject({ version: "2026-12-17T10:00:30.000001+00:00", agentStamp: "b".repeat(32) });
  });

  it("refuses a form that carries no agent stamp, saving nothing", async () => {
    const data = publish();
    data.delete("agent_stamp");
    const result = await updateListing({}, data);
    expect(result).toMatchObject({ error: "Reload the listing form and try again.", outcome: "rejected" });
    expect(state.order).toEqual([]);
  });
});

describe("checking a save whose answer was lost (round 9, finding 11)", () => {
  const LISTING = "6f1d1a52-5a3b-4c1e-9d2f-0a1b2c3d4e50";
  const REQUEST = "6f1d1a52-5a3b-4c1e-9d2f-0a1b2c3d4e5f";

  it("says whether it is live and the agent's limits on it, as read", async () => {
    state.listing = { id: LISTING, status: "active" };
    state.mandate = { status: "active" };
    expect(await checkListingEdit(LISTING, REQUEST, true)).toEqual({ outcome: "saved", version: "2026-12-17T10:00:30.000001+00:00", live: true, agent: "on" });
    state.listing = { id: LISTING, status: "draft" };
    state.mandate = null;
    expect(await checkListingEdit(LISTING, REQUEST, true)).toMatchObject({ live: false, agent: "off" });
    state.mandate = { status: "paused" };
    expect(await checkListingEdit(LISTING, REQUEST, true)).toMatchObject({ agent: "paused" });
  });

  it("leaves the agent unread when the form had none", async () => {
    state.mandate = { status: "active" };
    expect(await checkListingEdit(LISTING, REQUEST)).toMatchObject({ agent: null });
  });
});
